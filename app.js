<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>CBT TKA SD</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.css">
  <link rel="stylesheet" href="style.css?v=1.4.0">
</head>
<body>
  <div id="toast" class="toast"></div>
  <main id="app">
    <section id="loginView" class="login-wrap">
      <div class="login-brand">
        <div class="brand-mark" data-brand-logo>CBT</div>
        <p class="eyebrow" data-school-name-eyebrow>COMPUTER BASED TEST</p>
        <h1>CBT TKA SD</h1>
        <p class="muted">Platform latihan dan simulasi Tes Kemampuan Akademik Sekolah Dasar.</p>
        <p class="tiny muted" data-school-meta></p>
      </div>
      <form id="loginForm" class="panel login-card">
        <h2>Selamat datang</h2>
        <p class="muted">Masuk menggunakan akun yang diberikan sekolah.</p>
        <label>Masuk sebagai</label>
        <select id="loginRole"><option value="siswa">Siswa</option><option value="admin">Administrator</option></select>
        <label>Username</label><input id="username" autocomplete="username" required placeholder="Masukkan username">
        <label>Password</label><input id="password" type="password" autocomplete="current-password" required placeholder="Masukkan password">
        <button class="btn primary full" type="submit">Masuk ke aplikasi</button>
        <p class="tiny muted center">Jika mengalami kendala, hubungi administrator sekolah.</p>
      </form>
    </section>

    <section id="adminView" class="hidden">
      <aside class="sidebar">
        <div class="side-brand"><div class="brand-mark small" data-brand-logo>CBT</div><div><b>CBT TKA SD</b><small data-school-name>Panel Sekolah</small></div></div>
        <div class="side-user"><div class="avatar" id="adminAvatar">A</div><div><b id="adminName">Administrator</b><small>Administrator</small></div></div>
        <nav id="adminNav">
          <button class="nav-item active" data-page="dashboard">▦ <span>Dashboard</span></button>
          <button class="nav-item" data-page="students">♙ <span>Data Siswa</span></button>
          <button class="nav-item" data-page="classes">▤ <span>Data Kelas</span></button>
          <button class="nav-item" data-page="questions">✎ <span>Bank Soal</span></button>
          <button class="nav-item" data-page="stimulus">❡ <span>Teks Bacaan</span></button>
          <button class="nav-item" data-page="packages">▣ <span>Paket Ujian</span></button>
          <button class="nav-item" data-page="schedules">◷ <span>Jadwal Ujian</span></button>
          <button class="nav-item" data-page="results">▥ <span>Hasil Ujian</span></button>
          <button class="nav-item" data-page="cards">▭ <span>Kartu Peserta</span></button>
          <button class="nav-item" data-page="settings">⚙ <span>Pengaturan</span></button>
          <button class="nav-item" data-page="account">⚿ <span>Akun Admin</span></button>
        </nav>
        <button id="adminLogout" class="logout">↪ Keluar</button>
      </aside>
      <div class="main-area">
        <header class="topbar"><div><span class="eyebrow">ADMINISTRATOR</span><h2 id="pageTitle">Dashboard</h2></div><div class="top-right"><span class="status-dot"></span> Sistem aktif</div></header>
        <div id="adminContent" class="content"></div>
      </div>
    </section>

    <section id="studentView" class="hidden">
      <header class="student-top"><div class="side-brand"><div class="brand-mark small" data-brand-logo>CBT</div><div><b>CBT TKA SD</b><small data-school-name></small></div></div><div class="student-user"><span id="studentName"></span><button id="studentPw" class="btn light small-btn">Ganti password</button><button id="studentLogout" class="btn light small-btn">Keluar</button></div></header>
      <div id="studentContent" class="student-content"></div>
    </section>

    <section id="examView" class="hidden">
      <header class="exam-header"><div><b data-school-name-exam>CBT TKA SD</b><small id="examSubject">Ujian berlangsung</small></div><div class="exam-right"><span id="plgBadge" class="plg-badge hidden"></span><div class="timer" id="timer">00:00</div></div></header>
      <div class="exam-layout">
        <article class="panel question-panel">
          <div class="question-meta"><span id="questionCount">Soal 1</span><span id="saveState" class="save-state">Jawaban tersimpan</span></div>
          <div id="stimulusBox"></div>
          <div id="questionHint" class="question-hint hidden"></div>
          <div id="questionText" class="question-text"></div><img id="questionImage" class="question-image hidden" alt="">
          <div id="options" class="options"></div>
          <div class="question-actions"><button id="markBtn" class="btn light">☆ Tandai ragu-ragu</button><div><button id="prevBtn" class="btn light">Sebelumnya</button> <button id="nextBtn" class="btn primary">Berikutnya</button></div></div>
        </article>
        <aside class="panel question-nav"><h3>Navigasi soal</h3><div id="numberGrid" class="number-grid"></div><div class="legend"><span><i class="legend-dot answered"></i> Terjawab</span><span><i class="legend-dot marked"></i> Ragu-ragu</span><span><i class="legend-dot"></i> Kosong</span></div><button id="submitExam" class="btn danger full">Selesaikan ujian</button></aside>
      </div>
    </section>
  </main>

  <div id="guard" class="guard hidden" role="dialog" aria-modal="true">
    <div class="guard-card">
      <div class="guard-icon">⛶</div>
      <h2 id="guardTitle">Mode ujian</h2>
      <p id="guardText"></p>
      <button id="guardBtn" class="btn primary" type="button">Mulai ujian</button>
    </div>
  </div>
  <div id="printArea" class="print-area"></div>

  <div id="modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
    <div class="modal-card">
      <div class="modal-head"><h3 id="modalTitle"></h3><button id="modalClose" class="btn light small-btn" type="button" aria-label="Tutup">✕ Tutup</button></div>
      <div id="modalBody" class="modal-body"></div>
    </div>
  </div>

  <script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js" defer></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js" defer></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/contrib/auto-render.min.js" defer></script>
  <script src="app.js?v=1.4.1"></script>
</body>
</html>
