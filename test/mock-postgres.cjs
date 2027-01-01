const { newDb } = require('pg-mem')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const pg = require('pg')
const db = newDb()
const schema = readFileSync(join(__dirname, '../migrations/001_initial.sql'), 'utf8')
for (const statement of schema.match(/CREATE TABLE IF NOT EXISTS[\s\S]*?;/g) || []) db.public.none(statement)
pg.Pool = db.adapters.createPg().Pool
