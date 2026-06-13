require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const fs = require('fs');
const initSqlJs = require('sql.js');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

let db;
const DB_PATH = process.env.DB_PATH || './database.bin';

function initDB(SQL) {
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }
  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY, agent_id TEXT, invite_token TEXT UNIQUE,
      status TEXT DEFAULT 'waiting', created_at INTEGER, ended_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS participants (
      id TEXT PRIMARY KEY, session_id TEXT, role TEXT,
      name TEXT, joined_at INTEGER, left_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY, session_id TEXT, sender_name TEXT,
      sender_role TEXT, content TEXT, type TEXT DEFAULT 'text',
      file_url TEXT, file_name TEXT, sent_at INTEGER
    );
  `);
  saveDB();
}

function saveDB() {
  const data = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

function dbRun(sql, params = []) { db.run(sql, params); saveDB(); }

function dbGet(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  if (stmt.step()) { const row = stmt.getAsObject(); stmt.free(); return row; }
  stmt.free(); return null;
}

function dbAll(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free(); return rows;
}

if (!fs.existsSync('./uploads')) fs.mkdirSync('./uploads');
const storage = multer.diskStorage({
  destination: './uploads/',
  filename: (req, file, cb) => cb(null, uuidv4() + path.extname(file.originalname))
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

const activeSessions = {};

function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try { req.user = jwt.verify(token, process.env.JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Invalid token' }); }
}

app.post('/api/login', (req, res) => {
  const { password } = req.body;
  if (password !== process.env.AGENT_PASSWORD)
    return res.status(401).json({ error: 'Invalid password' });
  const agentId = 'agent_' + uuidv4().split('-')[0];
  const token = jwt.sign({ agentId, role: 'agent' }, process.env.JWT_SECRET, { expiresIn: '24h' });
  res.json({ token, agentId, role: 'agent' });
});

app.post('/api/sessions', authMiddleware, (req, res) => {
  if (req.user.role !== 'agent') return res.status(403).json({ error: 'Agents only' });
  const sessionId = uuidv4();
  const inviteToken = uuidv4().replace(/-/g, '').slice(0, 16);
  dbRun(`INSERT INTO sessions (id, agent_id, invite_token, status, created_at) VALUES (?, ?, ?, 'waiting', ?)`,
    [sessionId, req.user.agentId, inviteToken, Date.now()]);
  activeSessions[sessionId] = { participants: {}, recording: false };
  res.json({ sessionId, inviteToken, inviteUrl: `/join?token=${inviteToken}` });
});

app.get('/api/sessions/join/:token', (req, res) => {
  const session = dbGet(`SELECT * FROM sessions WHERE invite_token = ?`, [req.params.token]);
  if (!session) return res.status(404).json({ error: 'Invalid invite link' });
  if (session.status === 'ended') return res.status(410).json({ error: 'Session has ended' });
  const customerToken = jwt.sign(
    { role: 'customer', sessionId: session.id, name: 'Customer_' + Math.floor(Math.random() * 1000) },
    process.env.JWT_SECRET, { expiresIn: '2h' }
  );
  res.json({ token: customerToken, sessionId: session.id, role: 'customer' });
});

app.get('/api/sessions/:id', authMiddleware, (req, res) => {
  const session = dbGet(`SELECT * FROM sessions WHERE id = ?`, [req.params.id]);
  if (!session) return res.status(404).json({ error: 'Not found' });
  res.json({
    session,
    participants: dbAll(`SELECT * FROM participants WHERE session_id = ?`, [req.params.id]),
    messages: dbAll(`SELECT * FROM messages WHERE session_id = ? ORDER BY sent_at ASC`, [req.params.id])
  });
});

app.post('/api/sessions/:id/end', authMiddleware, (req, res) => {
  if (req.user.role !== 'agent') return res.status(403).json({ error: 'Agents only' });
  dbRun(`UPDATE sessions SET status = 'ended', ended_at = ? WHERE id = ?`, [Date.now(), req.params.id]);
  io.to(req.params.id).emit('session-ended', {});
  delete activeSessions[req.params.id];
  res.json({ success: true });
});

app.get('/api/admin/sessions', authMiddleware, (req, res) => {
  if (req.user.role !== 'agent') return res.status(403).json({ error: 'Agents only' });
  res.json({ sessions: dbAll(`SELECT * FROM sessions ORDER BY created_at DESC`) });
});

app.post('/api/upload', authMiddleware, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file' });
  res.json({ url: `/uploads/${req.file.filename}`, name: req.file.originalname });
});

app.get('/agent', (req, res) => res.sendFile(path.join(__dirname, '../frontend/agent/index.html')));
app.get('/join', (req, res) => res.sendFile(path.join(__dirname, '../frontend/customer/index.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, '../frontend/agent/admin.html')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, '../frontend/index.html')));

io.on('connection', (socket) => {
  socket.on('join-session', ({ sessionId, token, name }) => {
    try {
      const user = jwt.verify(token, process.env.JWT_SECRET);
      socket.sessionId = sessionId; socket.userRole = user.role;
      socket.userName = name || user.name || 'User';
      socket.join(sessionId);
      if (!activeSessions[sessionId]) activeSessions[sessionId] = { participants: {}, recording: false };
      activeSessions[sessionId].participants[socket.id] = { role: user.role, name: socket.userName };
      dbRun(`INSERT OR IGNORE INTO participants (id, session_id, role, name, joined_at) VALUES (?, ?, ?, ?, ?)`,
        [socket.id, sessionId, user.role, socket.userName, Date.now()]);
      socket.to(sessionId).emit('user-joined', { socketId: socket.id, role: user.role, name: socket.userName });
      const others = Object.entries(activeSessions[sessionId].participants)
        .filter(([sid]) => sid !== socket.id).map(([sid, info]) => ({ socketId: sid, ...info }));
      socket.emit('session-joined', { participants: others, sessionId });
    } catch { socket.emit('error', { message: 'Invalid token' }); }
  });

  socket.on('offer', ({ to, offer }) => io.to(to).emit('offer', { from: socket.id, offer }));
  socket.on('answer', ({ to, answer }) => io.to(to).emit('answer', { from: socket.id, answer }));
  socket.on('ice-candidate', ({ to, candidate }) => io.to(to).emit('ice-candidate', { from: socket.id, candidate }));

  socket.on('send-message', ({ sessionId, content, type = 'text', fileUrl, fileName }) => {
    const msg = { id: uuidv4(), sessionId, senderName: socket.userName, senderRole: socket.userRole,
      content, type, fileUrl, fileName, sentAt: Date.now() };
    dbRun(`INSERT INTO messages (id, session_id, sender_name, sender_role, content, type, file_url, file_name, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [msg.id, msg.sessionId, msg.senderName, msg.senderRole, msg.content, msg.type, msg.fileUrl||null, msg.fileName||null, msg.sentAt]);
    io.to(sessionId).emit('new-message', msg);
  });

  socket.on('recording-start', ({ sessionId }) => {
    if (activeSessions[sessionId]) activeSessions[sessionId].recording = true;
    io.to(sessionId).emit('recording-status', { recording: true });
  });

  socket.on('recording-stop', ({ sessionId }) => {
    if (activeSessions[sessionId]) activeSessions[sessionId].recording = false;
    io.to(sessionId).emit('recording-status', { recording: false });
  });

  socket.on('disconnect', () => {
    const { sessionId, userRole, userName } = socket;
    if (!sessionId) return;
    dbRun(`UPDATE participants SET left_at = ? WHERE id = ?`, [Date.now(), socket.id]);
    if (activeSessions[sessionId]) delete activeSessions[sessionId].participants[socket.id];
    socket.to(sessionId).emit('user-left', { socketId: socket.id, role: userRole, name: userName });
  });

  socket.on('leave-session', () => socket.disconnect());
});

const PORT = process.env.PORT || 3000;
initSqlJs().then(SQL => {
  initDB(SQL);
  server.listen(PORT, () => {
    console.log(`\n✅ AtomQuest Server running at http://localhost:${PORT}`);
    console.log(`   Agent Panel  : http://localhost:${PORT}/agent`);
    console.log(`   Agent Password: ${process.env.AGENT_PASSWORD}\n`);
  });
});