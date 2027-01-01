import 'reflect-metadata';
import { Body, CanActivate, ConflictException, Controller, ExecutionContext, Get, Injectable, Module, Patch, Post, Req, UnauthorizedException, UseGuards, ValidationPipe, BadRequestException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags, DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsIn, IsInt, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { hash, compare } from 'bcryptjs';
import initSqlJs, { Database } from 'sql.js';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'fs';
import { randomBytes, randomUUID } from 'crypto';
import { join } from 'path';
import { json } from 'express';
import { Pool } from 'pg';

// Local development keeps its existing SQLite data. Serverless deployments use PostgreSQL.
const isServerless = Boolean(process.env.VERCEL)
if (isServerless && !process.env.DATABASE_URL) throw new Error('DATABASE_URL is required on Vercel')
if ((isServerless || process.env.DATABASE_URL) && (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET) < 32)) throw new Error('JWT_SECRET must contain at least 32 bytes when using PostgreSQL')
let sqlite: Database | undefined
let pool: Pool | undefined
let jwtSecret = process.env.JWT_SECRET || ''
const dir = join(process.cwd(), 'data')
const persist = () => { if (!sqlite) return; const tmp=join(dir,'mood.sqlite.tmp'); writeFileSync(tmp,Buffer.from(sqlite.export())); renameSync(tmp,join(dir,'mood.sqlite')) }
const postgresQuery = (sql:string) => {
  let n = 0
  return sql.replace(/\busers\b/g, 'public.mood_users').replace(/\bentries\b/g, 'public.mood_entries').replace(/\?/g, () => `$${++n}`)
}
const all = async (sql:string, params:any[]=[]) => {
  if (pool) return (await pool.query(postgresQuery(sql), params)).rows
  if (!sqlite) throw new Error('Database is not initialized')
  const statement=sqlite.prepare(sql); const rows:any[]=[]
  try { statement.bind(params); while(statement.step()) rows.push(statement.getAsObject()); return rows } finally { statement.free() }
}
const one = async (sql:string, params:any[]=[]) => (await all(sql, params))[0] || null
const run = async (sql:string, params:any[]=[]) => {
  if (pool) { await pool.query(postgresQuery(sql), params); return }
  if (!sqlite) throw new Error('Database is not initialized')
  sqlite.run(sql, params); persist()
}
async function initDatabase() {
  if (process.env.DATABASE_URL) {
    const connection = new URL(process.env.DATABASE_URL)
    // Preserve certificate verification even if the supplied URL includes sslmode=require.
    connection.searchParams.delete('sslmode')
    pool = new Pool({connectionString: connection.toString(), max: 2, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000,
      ssl: process.env.PGSSL_DISABLE === 'true' && !isServerless ? false : {rejectUnauthorized: true, ...(process.env.DATABASE_CA_CERT ? {ca: process.env.DATABASE_CA_CERT.replace(/\\n/g, '\n')} : {})}})
    await pool.query('SELECT 1')
    return
  }
  mkdirSync(dir,{recursive:true})
  const secretPath=join(dir,'jwt-secret')
  if(!jwtSecret && !existsSync(secretPath)) writeFileSync(secretPath,randomBytes(48).toString('hex'),{mode:0o600})
  if(!jwtSecret) jwtSecret=readFileSync(secretPath,'utf8')
  const SQL=await initSqlJs(), file=join(dir,'mood.sqlite')
  sqlite=existsSync(file)?new SQL.Database(readFileSync(file)):new SQL.Database()
  sqlite.run('PRAGMA foreign_keys=ON')
  sqlite.run('CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,name TEXT,avatar TEXT)')
  sqlite.run('CREATE TABLE IF NOT EXISTS entries (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),date TEXT NOT NULL,created_at TEXT NOT NULL,mood INTEGER NOT NULL,feelings TEXT NOT NULL,journal_entry TEXT NOT NULL,sleep_hours REAL NOT NULL,UNIQUE(user_id,date))')
  persist()
}
class Credentials { @ApiProperty({example:'name@mail.com'}) @IsEmail() @MaxLength(254) email!:string; @ApiProperty({minLength:8,maxLength:72}) @IsString() @MinLength(8) @MaxLength(72) password!:string }
class Profile { @ApiProperty({example:'Jane Appleseed',maxLength:30}) @IsString() @Length(1,30) name!:string; @ApiPropertyOptional({description:'PNG or JPEG data URL, max 250 KB'}) @IsOptional() @IsString() @MaxLength(350000) avatar?:string }
class Entry { @ApiProperty({enum:[-2,-1,0,1,2]}) @IsInt() @IsIn([-2,-1,0,1,2]) mood!:number; @ApiProperty({type:[String],maxItems:3}) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(3) @IsString({each:true}) @IsIn(['Joyful','Down','Anxious','Calm','Excited','Frustrated','Lonely','Grateful','Overwhelmed','Motivated','Irritable','Peaceful','Tired','Hopeful','Confident','Stressed','Content','Disappointed','Optimistic','Restless'],{each:true}) feelings!:string[]; @ApiProperty({maxLength:150}) @IsString() @Length(1,150) journalEntry!:string; @ApiProperty({enum:[1,3.5,5.5,7.5,9]}) @IsIn([1,3.5,5.5,7.5,9]) sleepHours!:number; @ApiProperty({example:'2026-12-31'}) @Matches(/^\d{4}-\d{2}-\d{2}$/) date!:string }
@Injectable() class AuthGuard implements CanActivate { constructor(private jwt:JwtService){} async canActivate(ctx:ExecutionContext){const req=ctx.switchToHttp().getRequest(); const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]; try {req.user=await this.jwt.verifyAsync(token,{secret:jwtSecret})}catch{throw new UnauthorizedException('Please log in again')} if(!await one('SELECT id FROM users WHERE id=?',[req.user.sub]))throw new UnauthorizedException('Please log in again');return true} }
const userOut=(row:any)=>({id:row.id,email:row.email,name:row.name,avatar:row.avatar});
@ApiTags('Authentication') @Controller('auth') class AuthController { constructor(private jwt:JwtService){} private token(row:any){return {accessToken:this.jwt.sign({sub:row.id},{secret:jwtSecret,expiresIn:'7d'}),user:userOut(row)}}
@Post('register') async register(@Body() d:Credentials){const email=d.email.trim().toLowerCase();if(await one('SELECT id FROM users WHERE email=?',[email]))throw new ConflictException('This email is already registered');const id=randomUUID(), password=await hash(d.password,12);try{await run('INSERT INTO users (id,email,password) VALUES (?,?,?)',[id,email,password])}catch(error:any){if(error.code==='23505' || String(error.message).includes('UNIQUE constraint failed'))throw new ConflictException('This email is already registered');throw error}return this.token(await one('SELECT * FROM users WHERE id=?',[id]))}
@Post('login') async login(@Body() d:Credentials){const row=await one('SELECT * FROM users WHERE email=?',[d.email.trim().toLowerCase()]);if(!row || !(await compare(d.password,row.password)))throw new UnauthorizedException('Invalid email or password');return this.token(row)} }
@ApiTags('Profile') @ApiBearerAuth() @UseGuards(AuthGuard) @Controller('profile') class ProfileController { @Get() async get(@Req() req:any){return userOut(await one('SELECT * FROM users WHERE id=?',[req.user.sub]))} @Patch() async update(@Req() req:any,@Body() d:Profile){const name=d.name.trim();if(!name)throw new BadRequestException('Name is required');if(d.avatar){const m=d.avatar.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/);if(!m)throw new BadRequestException('Use a PNG or JPEG image');const bytes=Buffer.from(m[2],'base64');if(bytes.length>250*1024)throw new BadRequestException('Image must be at most 250 KB');const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;if((m[1]==='png'&&!png)||(m[1]==='jpeg'&&!jpeg))throw new BadRequestException('Invalid image');}await run('UPDATE users SET name=?, avatar=COALESCE(?,avatar) WHERE id=?',[name,d.avatar||null,req.user.sub]);return userOut(await one('SELECT * FROM users WHERE id=?',[req.user.sub]))} }
@ApiTags('Mood entries') @ApiBearerAuth() @UseGuards(AuthGuard) @Controller('entries') class EntriesController { @Get() async list(@Req() req:any){return (await all('SELECT * FROM entries WHERE user_id=? ORDER BY date ASC',[req.user.sub])).map(e=>({id:e.id,createdAt:e.created_at,date:e.date,mood:e.mood,feelings:JSON.parse(e.feelings),journalEntry:e.journal_entry,sleepHours:e.sleep_hours}))} @Post() async create(@Req() req:any,@Body() d:Entry){if(!d.journalEntry.trim())throw new BadRequestException('Reflection is required');if(Number.isNaN(Date.parse(d.date+'T00:00:00Z')) || new Date(d.date+'T00:00:00Z').toISOString().slice(0,10)!==d.date)throw new BadRequestException('Invalid date');if(await one('SELECT id FROM entries WHERE user_id=? AND date=?',[req.user.sub,d.date]))throw new ConflictException('A check-in already exists for this day');const id=randomUUID(), createdAt=new Date().toISOString();try{await run('INSERT INTO entries VALUES (?,?,?,?,?,?,?,?)',[id,req.user.sub,d.date,createdAt,d.mood,JSON.stringify(d.feelings),d.journalEntry.trim(),d.sleepHours])}catch(error:any){if(error.code==='23505' || String(error.message).includes('UNIQUE constraint failed'))throw new ConflictException('A check-in already exists for this day');throw error}return {id,createdAt,...d}} }
@Module({imports:[JwtModule.register({})],controllers:[AuthController,ProfileController,EntriesController],providers:[AuthGuard]}) class AppModule{}
async function bootstrap(){await initDatabase();const app=await NestFactory.create(AppModule,{bodyParser:false});app.use(json({limit:'400kb'}));app.enableCors({origin:['https://mood-tracker-frontend-silk.vercel.app', ...(process.env.FRONTEND_ORIGIN?.split(',').map(origin=>origin.trim()).filter(Boolean) || [])]});app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true}));const config=new DocumentBuilder().setTitle('Mood Tracker API').setDescription('Accounts, profiles and daily mood check-ins').setVersion('1.0').addBearerAuth().build();SwaggerModule.setup('api',app,SwaggerModule.createDocument(app,config));await app.listen(Number(process.env.PORT)||3000,'0.0.0.0')};bootstrap();


