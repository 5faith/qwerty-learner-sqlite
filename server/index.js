const express = require('express')
const fs = require('node:fs')
const path = require('node:path')
const Database = require('better-sqlite3')

const PORT = Number(process.env.PORT || 3001)
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'))
const STATIC_DIR = path.resolve(process.env.STATIC_DIR || path.join(process.cwd(), 'build'))

// 数据目录通过环境变量传入，Docker 部署时挂载到宿主机，容器重建不丢数据
fs.mkdirSync(DATA_DIR, { recursive: true })
const dbPath = path.join(DATA_DIR, 'qwerty.db')

const db = new Database(dbPath)
db.pragma('journal_mode = WAL')

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS word_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    word TEXT NOT NULL,
    timeStamp INTEGER NOT NULL,
    dict TEXT NOT NULL,
    chapter INTEGER,
    timing TEXT NOT NULL DEFAULT '[]',
    wrongCount INTEGER NOT NULL DEFAULT 0,
    mistakes TEXT NOT NULL DEFAULT '{}'
  );
  CREATE INDEX IF NOT EXISTS idx_word_records_dict_chapter ON word_records (dict, chapter);
  CREATE INDEX IF NOT EXISTS idx_word_records_time_stamp ON word_records (timeStamp);
  CREATE INDEX IF NOT EXISTS idx_word_records_wrong_count ON word_records (wrongCount);

  CREATE TABLE IF NOT EXISTS chapter_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dict TEXT NOT NULL,
    chapter INTEGER,
    timeStamp INTEGER NOT NULL,
    time INTEGER NOT NULL DEFAULT 0,
    correctCount INTEGER NOT NULL DEFAULT 0,
    wrongCount INTEGER NOT NULL DEFAULT 0,
    wordCount INTEGER NOT NULL DEFAULT 0,
    correctWordIndexes TEXT NOT NULL DEFAULT '[]',
    wordNumber INTEGER NOT NULL DEFAULT 0,
    wordRecordIds TEXT NOT NULL DEFAULT '[]'
  );
  CREATE INDEX IF NOT EXISTS idx_chapter_records_dict_chapter ON chapter_records (dict, chapter);
  CREATE INDEX IF NOT EXISTS idx_chapter_records_time_stamp ON chapter_records (timeStamp);

  CREATE TABLE IF NOT EXISTS review_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dict TEXT NOT NULL,
    "index" INTEGER NOT NULL DEFAULT 0,
    createTime INTEGER NOT NULL,
    isFinished INTEGER NOT NULL DEFAULT 0,
    words TEXT NOT NULL DEFAULT '[]'
  );
  CREATE INDEX IF NOT EXISTS idx_review_records_dict ON review_records (dict);
`)

function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

function toJson(value, fallback) {
  return JSON.stringify(value === undefined ? fallback : value)
}

const insertWordRecord = db.prepare(`
  INSERT INTO word_records (word, timeStamp, dict, chapter, timing, wrongCount, mistakes)
  VALUES (@word, @timeStamp, @dict, @chapter, @timing, @wrongCount, @mistakes)
`)
const insertWordRecordWithId = db.prepare(`
  INSERT INTO word_records (id, word, timeStamp, dict, chapter, timing, wrongCount, mistakes)
  VALUES (@id, @word, @timeStamp, @dict, @chapter, @timing, @wrongCount, @mistakes)
`)
const insertChapterRecord = db.prepare(`
  INSERT INTO chapter_records (dict, chapter, timeStamp, time, correctCount, wrongCount, wordCount, correctWordIndexes, wordNumber, wordRecordIds)
  VALUES (@dict, @chapter, @timeStamp, @time, @correctCount, @wrongCount, @wordCount, @correctWordIndexes, @wordNumber, @wordRecordIds)
`)
const insertChapterRecordWithId = db.prepare(`
  INSERT INTO chapter_records (id, dict, chapter, timeStamp, time, correctCount, wrongCount, wordCount, correctWordIndexes, wordNumber, wordRecordIds)
  VALUES (@id, @dict, @chapter, @timeStamp, @time, @correctCount, @wrongCount, @wordCount, @correctWordIndexes, @wordNumber, @wordRecordIds)
`)
const insertReviewRecord = db.prepare(`
  INSERT INTO review_records (dict, "index", createTime, isFinished, words)
  VALUES (@dict, @index, @createTime, @isFinished, @words)
`)
const insertReviewRecordWithId = db.prepare(`
  INSERT INTO review_records (id, dict, "index", createTime, isFinished, words)
  VALUES (@id, @dict, @index, @createTime, @isFinished, @words)
`)
const upsertSetting = db.prepare(`
  INSERT INTO settings (key, value) VALUES (?, ?)
  ON CONFLICT(key) DO UPDATE SET value = excluded.value
`)

function wordRecordParams(record) {
  return {
    word: String(record.word ?? ''),
    timeStamp: Number(record.timeStamp ?? Math.floor(Date.now() / 1000)),
    dict: String(record.dict ?? ''),
    chapter: record.chapter === null || record.chapter === undefined ? null : Number(record.chapter),
    timing: toJson(record.timing, []),
    wrongCount: Number(record.wrongCount ?? 0),
    mistakes: toJson(record.mistakes, {}),
  }
}

function chapterRecordParams(record) {
  return {
    dict: String(record.dict ?? ''),
    chapter: record.chapter === null || record.chapter === undefined ? null : Number(record.chapter),
    timeStamp: Number(record.timeStamp ?? Math.floor(Date.now() / 1000)),
    time: Number(record.time ?? 0),
    correctCount: Number(record.correctCount ?? 0),
    wrongCount: Number(record.wrongCount ?? 0),
    wordCount: Number(record.wordCount ?? 0),
    correctWordIndexes: toJson(record.correctWordIndexes, []),
    wordNumber: Number(record.wordNumber ?? 0),
    wordRecordIds: toJson(record.wordRecordIds, []),
  }
}

function reviewRecordParams(record) {
  return {
    dict: String(record.dict ?? ''),
    index: Number(record.index ?? 0),
    createTime: Number(record.createTime ?? Math.floor(Date.now() / 1000)),
    isFinished: record.isFinished ? 1 : 0,
    words: toJson(record.words, []),
  }
}

function mapWordRecordRow(row) {
  return {
    id: row.id,
    word: row.word,
    timeStamp: row.timeStamp,
    dict: row.dict,
    chapter: row.chapter,
    timing: parseJson(row.timing, []),
    wrongCount: row.wrongCount,
    mistakes: parseJson(row.mistakes, {}),
  }
}

function mapChapterRecordRow(row) {
  return {
    id: row.id,
    dict: row.dict,
    chapter: row.chapter,
    timeStamp: row.timeStamp,
    time: row.time,
    correctCount: row.correctCount,
    wrongCount: row.wrongCount,
    wordCount: row.wordCount,
    correctWordIndexes: parseJson(row.correctWordIndexes, []),
    wordNumber: row.wordNumber,
    wordRecordIds: parseJson(row.wordRecordIds, []),
  }
}

function mapReviewRecordRow(row) {
  return {
    id: row.id,
    dict: row.dict,
    index: row.index,
    createTime: row.createTime,
    isFinished: Boolean(row.isFinished),
    words: parseJson(row.words, []),
  }
}

function buildWordRecordWhere(query) {
  const clauses = []
  const params = []

  if (query.dict) {
    clauses.push('dict = ?')
    params.push(String(query.dict))
  }
  if (query.chapter !== undefined) {
    if (query.chapter === 'null') {
      clauses.push('chapter IS NULL')
    } else {
      clauses.push('chapter = ?')
      params.push(Number(query.chapter))
    }
  }
  if (query.wrongCountAbove !== undefined) {
    clauses.push('wrongCount > ?')
    params.push(Number(query.wrongCountAbove))
  }
  if (query.timeStampFrom !== undefined) {
    clauses.push('timeStamp >= ?')
    params.push(Number(query.timeStampFrom))
  }
  if (query.timeStampTo !== undefined) {
    clauses.push('timeStamp <= ?')
    params.push(Number(query.timeStampTo))
  }

  return { where: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '', params }
}

function buildChapterRecordWhere(query) {
  const clauses = []
  const params = []

  if (query.dict) {
    clauses.push('dict = ?')
    params.push(String(query.dict))
  }
  if (query.chapter !== undefined) {
    if (query.chapter === 'null') {
      clauses.push('chapter IS NULL')
    } else {
      clauses.push('chapter = ?')
      params.push(Number(query.chapter))
    }
  }

  return { where: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '', params }
}

function normalizeImportPayload(body) {
  // 兼容旧版本浏览器端 Dexie 导出的 gzip JSON，方便用户迁移历史练习数据
  if (body && body.formatName === 'dexie') {
    const tables = body.data?.data ?? []
    const rowsByTable = Object.fromEntries(
      tables.map((table) => [table.tableName, Array.isArray(table.rows) ? table.rows : []]),
    )
    return {
      settings: undefined,
      wordRecords: rowsByTable.wordRecords ?? [],
      chapterRecords: rowsByTable.chapterRecords ?? [],
      reviewRecords: rowsByTable.reviewRecords ?? [],
    }
  }

  return {
    settings: body && typeof body.settings === 'object' && body.settings !== null ? body.settings : undefined,
    wordRecords: Array.isArray(body?.wordRecords) ? body.wordRecords : [],
    chapterRecords: Array.isArray(body?.chapterRecords) ? body.chapterRecords : [],
    reviewRecords: Array.isArray(body?.reviewRecords) ? body.reviewRecords : [],
  }
}

const app = express()
app.use(express.json({ limit: '100mb' }))

app.get('/api/health', (req, res) => {
  res.json({ ok: true })
})

// ---------- 设置项 ----------
app.get('/api/settings', (req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all()
  const settings = Object.fromEntries(rows.map((row) => [row.key, parseJson(row.value, null)]))
  res.json(settings)
})

app.get('/api/settings/:key', (req, res) => {
  const row = db.prepare('SELECT key, value FROM settings WHERE key = ?').get(req.params.key)
  if (!row) {
    res.status(404).json({ error: 'Setting not found' })
    return
  }
  res.json({ key: row.key, value: parseJson(row.value, null) })
})

app.put('/api/settings/:key', (req, res) => {
  const value = req.body?.value === undefined ? null : req.body.value
  upsertSetting.run(req.params.key, JSON.stringify(value))
  res.json({ ok: true })
})

app.delete('/api/settings/:key', (req, res) => {
  db.prepare('DELETE FROM settings WHERE key = ?').run(req.params.key)
  res.json({ ok: true })
})

// ---------- 单词练习记录 ----------
app.get('/api/word-records/count', (req, res) => {
  const { where, params } = buildWordRecordWhere(req.query)
  const row = db.prepare(`SELECT COUNT(*) AS count FROM word_records ${where}`).get(...params)
  res.json({ count: row.count })
})

app.get('/api/word-records', (req, res) => {
  const { where, params } = buildWordRecordWhere(req.query)
  let sql = `SELECT * FROM word_records ${where}`

  if (req.query.orderBy === 'timeStamp') {
    sql += ' ORDER BY timeStamp ASC'
  } else if (req.query.orderBy === 'id') {
    sql += ' ORDER BY id ASC'
  }

  const limit = Number.parseInt(req.query.limit, 10)
  if (Number.isFinite(limit) && limit > 0) {
    sql += ` LIMIT ${limit}`
  }

  const rows = db.prepare(sql).all(...params)
  res.json(rows.map(mapWordRecordRow))
})

app.post('/api/word-records', (req, res) => {
  const params = wordRecordParams(req.body ?? {})
  if (!params.word || !params.dict) {
    res.status(400).json({ error: 'word 和 dict 不能为空' })
    return
  }
  const info = insertWordRecord.run(params)
  res.json({ id: Number(info.lastInsertRowid) })
})

app.delete('/api/word-records', (req, res) => {
  const { word, dict } = req.query
  if (!word || !dict) {
    res.status(400).json({ error: 'word 和 dict 不能为空' })
    return
  }
  const info = db.prepare('DELETE FROM word_records WHERE word = ? AND dict = ?').run(String(word), String(dict))
  res.json({ deleted: info.changes })
})

// ---------- 章节练习记录 ----------
app.get('/api/chapter-records/count', (req, res) => {
  const { where, params } = buildChapterRecordWhere(req.query)
  const row = db.prepare(`SELECT COUNT(*) AS count FROM chapter_records ${where}`).get(...params)
  res.json({ count: row.count })
})

app.get('/api/chapter-records', (req, res) => {
  const { where, params } = buildChapterRecordWhere(req.query)
  let sql = `SELECT * FROM chapter_records ${where}`
  if (req.query.orderBy === 'timeStamp') {
    sql += ' ORDER BY timeStamp ASC'
  }
  const rows = db.prepare(sql).all(...params)
  res.json(rows.map(mapChapterRecordRow))
})

app.post('/api/chapter-records', (req, res) => {
  const params = chapterRecordParams(req.body ?? {})
  if (!params.dict) {
    res.status(400).json({ error: 'dict 不能为空' })
    return
  }
  const info = insertChapterRecord.run(params)
  res.json({ id: Number(info.lastInsertRowid) })
})

// ---------- 复习记录 ----------
app.get('/api/review-records', (req, res) => {
  const rows = req.query.dict
    ? db.prepare('SELECT * FROM review_records WHERE dict = ?').all(String(req.query.dict))
    : db.prepare('SELECT * FROM review_records').all()
  res.json(rows.map(mapReviewRecordRow))
})

app.post('/api/review-records', (req, res) => {
  const params = reviewRecordParams(req.body ?? {})
  if (!params.dict) {
    res.status(400).json({ error: 'dict 不能为空' })
    return
  }

  const id = Number(req.body?.id)
  if (Number.isInteger(id) && id > 0) {
    const info = db
      .prepare(
        'UPDATE review_records SET dict = @dict, "index" = @index, createTime = @createTime, isFinished = @isFinished, words = @words WHERE id = @id',
      )
      .run({ ...params, id })
    if (info.changes > 0) {
      res.json({ id })
      return
    }
  }

  const info = insertReviewRecord.run(params)
  res.json({ id: Number(info.lastInsertRowid) })
})

// ---------- 数据导入 / 导出 ----------
app.get('/api/export', (req, res) => {
  const settings = Object.fromEntries(
    db
      .prepare('SELECT key, value FROM settings')
      .all()
      .map((row) => [row.key, parseJson(row.value, null)]),
  )
  const wordRecords = db.prepare('SELECT * FROM word_records').all().map(mapWordRecordRow)
  const chapterRecords = db.prepare('SELECT * FROM chapter_records').all().map(mapChapterRecordRow)
  const reviewRecords = db.prepare('SELECT * FROM review_records').all().map(mapReviewRecordRow)

  console.info(
    `[server] 导出数据: settings=${Object.keys(settings).length}, wordRecords=${wordRecords.length}, chapterRecords=${chapterRecords.length}, reviewRecords=${reviewRecords.length}`,
  )
  res.json({
    format: 'qwerty-learner',
    version: 1,
    exportedAt: Date.now(),
    settings,
    wordRecords,
    chapterRecords,
    reviewRecords,
  })
})

app.post('/api/import', (req, res) => {
  const payload = normalizeImportPayload(req.body)

  const importAll = db.transaction(() => {
    db.prepare('DELETE FROM word_records').run()
    db.prepare('DELETE FROM chapter_records').run()
    db.prepare('DELETE FROM review_records').run()

    if (payload.settings) {
      db.prepare('DELETE FROM settings').run()
      for (const [key, value] of Object.entries(payload.settings)) {
        upsertSetting.run(key, JSON.stringify(value))
      }
    }

    for (const record of payload.wordRecords) {
      const params = wordRecordParams(record)
      if (Number.isInteger(Number(record.id)) && Number(record.id) > 0) {
        insertWordRecordWithId.run({ ...params, id: Number(record.id) })
      } else {
        insertWordRecord.run(params)
      }
    }

    for (const record of payload.chapterRecords) {
      const params = chapterRecordParams(record)
      if (Number.isInteger(Number(record.id)) && Number(record.id) > 0) {
        insertChapterRecordWithId.run({ ...params, id: Number(record.id) })
      } else {
        insertChapterRecord.run(params)
      }
    }

    for (const record of payload.reviewRecords) {
      const params = reviewRecordParams(record)
      if (Number.isInteger(Number(record.id)) && Number(record.id) > 0) {
        insertReviewRecordWithId.run({ ...params, id: Number(record.id) })
      } else {
        insertReviewRecord.run(params)
      }
    }
  })

  importAll()

  console.info(
    `[server] 导入数据: wordRecords=${payload.wordRecords.length}, chapterRecords=${payload.chapterRecords.length}, reviewRecords=${payload.reviewRecords.length}`,
  )
  res.json({
    ok: true,
    wordRecords: payload.wordRecords.length,
    chapterRecords: payload.chapterRecords.length,
    reviewRecords: payload.reviewRecords.length,
  })
})

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API Not Found' })
})

// ---------- 前端静态资源 ----------
if (fs.existsSync(STATIC_DIR)) {
  app.use(express.static(STATIC_DIR))
  app.get('*', (req, res) => {
    res.sendFile(path.join(STATIC_DIR, 'index.html'))
  })
} else {
  app.get('/', (req, res) => {
    res.type('text/plain').send('Qwerty Learner API server is running.')
  })
}

app.use((err, req, res, next) => {
  console.error(`[server] 请求处理失败 ${req.method} ${req.originalUrl}`, err)
  res.status(500).json({ error: err?.message ?? 'Internal Server Error' })
})

const server = app.listen(PORT, () => {
  console.info(`[server] 数据目录: ${DATA_DIR}`)
  console.info(`[server] SQLite 数据库: ${dbPath}`)
  console.info(`[server] 静态资源目录: ${STATIC_DIR}`)
  console.info(`[server] HTTP 服务已启动: http://0.0.0.0:${PORT}`)
})

process.on('SIGTERM', () => {
  server.close(() => {
    db.close()
    process.exit(0)
  })
})
