# ⚡ AtomQuest Video Support Platform

Real-time video support platform built for AtomQuest Hackathon 1.0 Grand Finale.

---

## 🚀 Quick Start (5 Minutes)

### Prerequisites
- **Node.js** v18+ → https://nodejs.org
- **Git** → https://git-scm.com

### Step 1 — Install Dependencies
```bash
cd backend
npm install
```

### Step 2 — Start the Server
```bash
npm start
```

### Step 3 — Open in Browser
- **Homepage:** http://localhost:3000
- **Agent Panel:** http://localhost:3000/agent
- **Admin Dashboard:** http://localhost:3000/admin
- **Agent Password:** `agent123`

---

## 📋 How to Demo (for Judges)

### Full End-to-End Demo Flow:

**1. Open Agent Panel**
   - Go to http://localhost:3000/agent
   - Password: `agent123`
   - Click **"+ New Session"**
   - Camera/mic permission will be requested

**2. Share Invite Link**
   - Copy the invite link shown in the sidebar
   - Open it in a new tab (or different browser/incognito)

**3. Customer Joins**
   - Enter a name and click **"Join Call"**
   - Both participants will see each other on video

**4. Test Features**
   - Send chat messages from both sides
   - Toggle mute / stop video
   - Share a file via the 📎 button
   - Start/stop recording (badge appears on customer side)

**5. End Session**
   - Agent clicks **"End Session"**
   - Customer is notified automatically

**6. Admin Dashboard**
   - Go to http://localhost:3000/admin
   - See all session history, durations, statuses

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────┐
│                   Web Browser                        │
│  Agent Page (/agent)   Customer Page (/join?token=)  │
└──────────────┬──────────────────────┬───────────────┘
               │                      │
               ▼                      ▼
┌─────────────────────────────────────────────────────┐
│              Node.js + Express Server                │
│                                                      │
│  REST API (/api/*)     Socket.io (WebRTC signaling)  │
│  - Auth (JWT)          - offer/answer/ice-candidate  │
│  - Session CRUD        - chat messages               │
│  - File uploads        - recording status            │
└──────────────────────────┬──────────────────────────┘
                           │
                           ▼
              ┌────────────────────────┐
              │  SQLite Database       │
              │  - sessions table      │
              │  - participants table  │
              │  - messages table      │
              └────────────────────────┘
```

**WebRTC Flow:**
- Media streams are negotiated via our server (Socket.io signaling)
- ICE candidates exchanged through server (STUN for NAT traversal)
- No third-party video APIs used

---

## ✅ Features Implemented

### Must-Have (Core)
- [x] Session creation with shareable invite links
- [x] Browser-based — no app installation needed
- [x] Participant tracking (join/leave times persisted)
- [x] Clean session termination
- [x] Session history queryable via admin dashboard
- [x] Two-way audio & video via WebRTC
- [x] Media signaling through own server
- [x] Mute audio / toggle video controls
- [x] Real-time in-call chat
- [x] Chat history persisted in database
- [x] Two roles: Agent (full control) vs Customer (read-only access)
- [x] JWT-based access control
- [x] Invite-only customer joining

### Good-to-Have (Bonus)
- [x] Recording start/stop with status indicator
- [x] File sharing in chat (images, PDFs, documents)
- [x] Admin dashboard with live session monitoring
- [x] Force-end sessions from admin panel

---

## 🔧 Configuration

Edit `backend/.env` to change settings:
```env
PORT=3000
JWT_SECRET=your_secret_here
AGENT_PASSWORD=your_password_here
```

---

## 📁 Project Structure

```
atomquest/
├── backend/
│   ├── server.js          # Main server (Express + Socket.io)
│   ├── package.json
│   ├── .env               # Config (port, password, JWT secret)
│   └── uploads/           # Uploaded files (auto-created)
└── frontend/
    ├── index.html          # Landing page
    ├── agent/
    │   ├── index.html      # Agent panel (login + session + video)
    │   └── admin.html      # Admin dashboard
    └── customer/
        └── index.html      # Customer join page
```

---

## 📊 Tech Stack

| Layer | Technology |
|---|---|
| Backend | Node.js, Express |
| Real-time | Socket.io |
| Video/Audio | WebRTC (browser-native) |
| Database | SQLite (better-sqlite3) |
| Auth | JWT (jsonwebtoken) |
| File Upload | Multer |
| Frontend | Vanilla HTML/CSS/JS |

---

## ⚠️ Known Limitations

- WebRTC works best on same network / with STUN server; for production across internet, a TURN server is needed
- Recording status is tracked but actual media recording requires MediaRecorder API (client-side) or a media server
- Single-page architecture — designed for 2-person calls (1 agent + 1 customer)

---

## 🎯 For Judges

**Login credentials:**
- Agent password: `agent123`
- Customer: no password needed — join via invite link

**To switch roles during judging:**
- Open http://localhost:3000/agent in one browser tab
- Open the invite link in another tab (incognito works great)
