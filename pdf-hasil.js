/* pdf-hasil.js — PDF lembar hasil ujian dibuat LANGSUNG (jsPDF), bergaya naskah soal ujian sekolah.
   Dipanggil dari app.js: unduhPdfLembar(d, admin). Butuh jsPDF (cdnjs) dan fungsi global app.js:
   state, toast, driveUrl, TIPE, namaFileLembar, printHtmlA4, lembarHtml. */
(function () {
  'use strict';
  var CL = { ok: [15, 122, 86], okBg: [217, 242, 230], bad: [181, 38, 61], badBg: [251, 213, 218], mut: [95, 105, 122], ink: [0, 0, 0], line: [200, 205, 215] };

  /* Font bawaan PDF hanya mendukung Latin: simbol lain diganti / dibuang agar tidak jadi karakter rusak */
  function clean(s) {
    var M = { '√': 'akar ', '≤': '<=', '≥': '>=', 'π': 'pi', '→': '->', '≠': '!=', '∞': 'tak hingga', 'α': 'alfa', 'β': 'beta', '≈': '~', '✓': '', '✗': '' };
    return String(s == null ? '' : s).replace(/\r/g, '')
      .replace(/[√≤≥π→≠∞αβ≈✓✗]/g, function (c) { return M[c] || ''; })
      .replace(/[\u2000-\u200B\u00A0]/g, ' ')
      .replace(/[^\x09\x0A\x20-\x7E\u00A1-\u00FF\u2018\u2019\u201C\u201D\u2013\u2014\u2026\u2022\u20AC]/g, '');
  }

  /* Muat gambar (Google Drive / URL) jadi JPEG data-URL; gagal (CORS/timeout) -> null */
  var IMC = {};
  function loadImg(url) {
    url = String(url || '').trim();
    if (!url) return Promise.resolve(null);
    var u = driveUrl(url);
    if (IMC[u]) return IMC[u];
    return (IMC[u] = new Promise(function (res) {
      var t = setTimeout(function () { res(null); }, 8000), im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = function () {
        clearTimeout(t);
        try {
          var w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, 900 / Math.max(w, h)), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
          var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
          res({ data: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height });
        } catch (e) { res(null); }
      };
      im.onerror = function () { clearTimeout(t); res(null); };
      im.src = u;
    }));
  }

  window.unduhPdfLembar = async function (d, admin) {
    var J = window.jspdf && window.jspdf.jsPDF;
    if (!J) { toast('Pustaka PDF belum termuat (butuh internet sekali). Memakai cetak biasa.'); printHtmlA4(lembarHtml(d, admin, '', true), true, namaFileLembar(d)); return; }
    toast('Membuat PDF...');
    try {
      var S = state.sekolah || {}, P = state.profile || {};
      var sw = d.siswa || { nama: P.nama, kelas: P.kelas, nisn: P.nisn };
      var Q = d.questions || [], ST = d.stimuli || {};

      /* ---- muat semua gambar lebih dulu ---- */
      var urls = [S.logo];
      Q.forEach(function (q) { urls.push(q.gambar); (q.opsi || []).forEach(function (o) { urls.push(o.gambar); }); });
      Object.keys(ST).forEach(function (k) { urls.push(ST[k].gambar); });
      var uniq = urls.filter(function (u, i) { return u && urls.indexOf(u) === i; });
      var got = await Promise.all(uniq.map(loadImg)), IM = {}, skipped = 0;
      uniq.forEach(function (u, i) { IM[u] = got[i]; });
      var getImg = function (u) { if (!u) return null; var r = IM[u] || null; return r; };

      /* ---- dokumen ---- */
      var doc = new J({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      var PW = 210, PH = 297, ML = 20, MR = 20, MT = 16, MB = 20, CW = PW - ML - MR, y = MT;
      var SZ = 11, LH = SZ * 0.3528 * 1.32;
      var F = function (st, sz) { doc.setFont('times', st || 'normal'); if (sz) doc.setFontSize(sz); };
      var tc = function (c) { doc.setTextColor(c[0], c[1], c[2]); };
      var fc = function (c) { doc.setFillColor(c[0], c[1], c[2]); };
      var dc = function (c) { doc.setDrawColor(c[0], c[1], c[2]); };
      var wrap = function (t, w, st, sz) { F(st, sz); return doc.splitTextToSize(clean(t) || ' ', w); };
      var put = function (ls, x, yt, lh) { ls.forEach(function (t, i) { doc.text(t, x, yt + i * lh + lh * 0.72); }); };
      var imgBox = function (im, mw, mh) { var k = Math.min(mw / im.w, mh / im.h, 0.3); return { w: im.w * k, h: im.h * k }; };

      /* ---- kop & judul (seperti naskah ujian) ---- */
      var nama = S.namaSekolah || 'CBT TKA SD';
      var sub = [S.alamat, S.npsn ? 'NPSN ' + S.npsn : ''].filter(Boolean).join(' · ');
      var logo = getImg(S.logo);
      if (logo) { var lb = imgBox(logo, 18, 18); doc.addImage(logo.data, 'JPEG', ML, y, lb.w, lb.h); }
      F('bold', 14); tc(CL.ink); doc.text(clean(nama).toUpperCase(), PW / 2, y + 6, { align: 'center' });
      F('normal', 9.5); tc(CL.mut);
      if (sub) doc.text(clean(sub), PW / 2, y + 11.5, { align: 'center' });
      if (S.tahunAjaran) doc.text('Tahun Ajaran ' + clean(S.tahunAjaran), PW / 2, y + (sub ? 16 : 11.5), { align: 'center' });
      y += 21;
      dc(CL.ink); doc.setLineWidth(0.9); doc.line(ML, y, PW - MR, y); doc.setLineWidth(0.25); doc.line(ML, y + 1.3, PW - MR, y + 1.3);
      y += 7;
      F('bold', 13); tc(CL.ink);
      var jud = 'LEMBAR HASIL UJIAN', jw = doc.getTextWidth(jud);
      doc.text(jud, PW / 2, y, { align: 'center' }); doc.setLineWidth(0.3); doc.line(PW / 2 - jw / 2, y + 1, PW / 2 + jw / 2, y + 1);
      /* nilai akhir: kotak di sebelah kanan judul */
      var nn = Number(d.nilai), band = !isFinite(nn) ? CL.mut : nn >= 75 ? CL.ok : nn >= 50 ? [185, 121, 26] : CL.bad;
      var bandBg = !isFinite(nn) ? [244, 246, 250] : nn >= 75 ? [234, 247, 241] : nn >= 50 ? [255, 247, 230] : [255, 241, 243];
      var bx = PW - MR - 38, by = y - 3.2, bw = 38, bhh = 19.5;
      dc(band); fc(bandBg); doc.setLineWidth(0.5); doc.roundedRect(bx, by, bw, bhh, 2, 2, 'FD');
      F('bold', 7.5); tc(CL.mut); doc.text('NILAI AKHIR', bx + bw / 2, by + 5, { align: 'center' });
      F('bold', 24); tc(band); doc.text(clean(String(d.nilai == null ? '-' : d.nilai)), bx + bw / 2, by + 14, { align: 'center' });
      F('normal', 7.5); tc(CL.mut); doc.text('dari 100', bx + bw / 2, by + 17.8, { align: 'center' });
      y += 6; F('bold', 11);
      if (d.mapel) { doc.text(clean(d.mapel).toUpperCase(), PW / 2, y, { align: 'center' }); y += 5; }
      if (d.jadwal) { F('normal', 10.5); doc.text(doc.splitTextToSize(clean(d.jadwal), 84)[0], PW / 2, y, { align: 'center' }); y += 5; }
      y += 7;

      /* ---- identitas ---- */
      var mu = new Date(d.mulai), se = new Date(d.selesai), okMu = !isNaN(mu), okSe = !isNaN(se);
      var jam = function (t) { return t.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':'); };
      var dur = okMu && okSe ? Math.max(1, Math.round((se - mu) / 60000)) : 0;
      var idr = [['Nama', sw.nama], ['Kelas', sw.kelas], ['NISN', sw.nisn && sw.nisn !== '-' ? sw.nisn : ''], ['Mata Pelajaran', d.mapel], ['Paket Soal', d.paket],
        ['Hari / Tanggal', okMu ? mu.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ', ' + jam(mu) + (okSe ? ' s.d. ' + jam(se) + ' WIB' : '') : ''],
        ['Lama Pengerjaan', dur ? dur + ' menit' : '']].filter(function (r) { return String(r[1] || '').trim() && r[1] !== 'undefined'; });
      F('normal', 11); tc(CL.ink);
      idr.forEach(function (r) {
        var ls = wrap(r[1], CW - 58, 'normal', 11);
        F('normal', 11); doc.text(r[0], ML + 6, y); doc.text(':', ML + 46, y);
        ls.forEach(function (t, i) { doc.text(t, ML + 50, y + i * 5); }); y += ls.length * 5 + 0.8;
      });
      y += 3;

      /* ---- satu panel: ringkasan (atas) + keterangan warna (bawah) ---- */
      var tot = Q.length || ((+d.benar || 0) + (+d.salah || 0) + (+d.kosong || 0));
      var sh = 14, lgH = 9.5, sy = y, sw4 = CW / 4;
      dc(CL.line); fc([249, 250, 252]); doc.setLineWidth(0.35); doc.roundedRect(ML, sy, CW, sh + lgH, 2, 2, 'FD');
      [['BENAR', d.benar || 0, CL.ok], ['SALAH', d.salah || 0, CL.bad], ['KOSONG', d.kosong || 0, CL.mut], ['TOTAL SOAL', tot, CL.ink]].forEach(function (st4, i) {
        var cx = ML + sw4 * i + sw4 / 2;
        if (i) { dc(CL.line); doc.setLineWidth(0.25); doc.line(ML + sw4 * i, sy + 3, ML + sw4 * i, sy + sh - 2); }
        F('bold', 15); tc(st4[2]); doc.text(String(st4[1]), cx, sy + 7.6, { align: 'center' });
        F('normal', 7.5); tc(CL.mut); doc.text(st4[0], cx, sy + 12, { align: 'center' });
      });
      dc(CL.line); doc.setLineWidth(0.25); doc.line(ML + 3, sy + sh, PW - MR - 3, sy + sh);
      /* keterangan warna: rata tengah di dalam panel */
      var legItems = [['Jawaban siswa benar', 'ok'], ['Jawaban siswa salah', 'bad'], ['Kunci jawaban', 'key']];
      var SWW = 8, SWH = 4, GAP = 2.2, GP = 9;
      F('bold', 8.5); var kw = doc.getTextWidth('Keterangan:');
      F('normal', 8.5);
      var wid = legItems.map(function (k) { return SWW + GAP + doc.getTextWidth(k[0]); });
      var total = kw + 6 + wid.reduce(function (p, q) { return p + q; }, 0) + GP * (legItems.length - 1);
      var lx = ML + (CW - total) / 2, ly = sy + sh + (lgH - SWH) / 2;
      F('bold', 8.5); tc(CL.ink); doc.text('Keterangan:', lx, ly + SWH / 2 + 1.1);
      lx += kw + 6;
      legItems.forEach(function (k, i) {
        if (k[1] === 'ok') { fc(CL.okBg); dc(CL.ok); doc.setLineWidth(0.3); doc.roundedRect(lx, ly, SWW, SWH, 0.9, 0.9, 'FD'); }
        else if (k[1] === 'bad') { fc(CL.badBg); dc(CL.bad); doc.setLineWidth(0.3); doc.roundedRect(lx, ly, SWW, SWH, 0.9, 0.9, 'FD'); }
        else { dc(CL.ok); doc.setLineWidth(0.4); doc.roundedRect(lx, ly, SWW, SWH, 0.9, 0.9, 'S'); }
        F('normal', 8.5); tc(CL.ink); doc.text(k[0], lx + SWW + GAP, ly + SWH / 2 + 1.1);
        lx += wid[i] + GP;
      });
      y += sh + lgH + 6;

      /* ---- tata letak soal ---- */
      var addPageIf = function (h) { if (y + h > PH - MB) { doc.addPage(); y = MT; } };
      var cs = function (o) { var s = !!o.dipilih, k = !!o.kunci; return s && k ? 'ok' : s ? 'bad' : k ? 'key' : 'off'; };
      var tagOf = function (c) { return c === 'ok' ? '  (dipilih, benar)' : c === 'bad' ? '  (dipilih, salah)' : c === 'key' ? '  (kunci jawaban)' : ''; };

      function planOpts(q) {
        var x0 = ML + 7, w = CW - 7, op = q.opsi || [];
        var items = op.map(function (o) {
          var c = cs(o); return { kode: String(o.kode || '').toLowerCase() + '.', c: c, txt: clean(o.teks) + tagOf(c), gam: o.gambar };
        });
        var hasImg = items.some(function (it) { return it.gam; });
        var grid = !hasImg && items.length >= 2 && items.length <= 6 && items.every(function (it) {
          F(it.c === 'off' ? 'normal' : 'bold', SZ); return doc.getTextWidth(it.txt) <= w / 2 - 9;
        });
        var rows = [];
        if (grid) {
          var half = Math.ceil(items.length / 2);
          for (var i = 0; i < half; i++) rows.push({ cells: [items[i], items[i + half]].filter(Boolean), cw: w / 2, h: LH + 0.8 });
        } else {
          items.forEach(function (it) {
            it.lines = wrap(it.txt, w - 8, it.c === 'off' ? 'normal' : 'bold', SZ);
            var im = it.gam ? getImg(it.gam) : null; if (it.gam && !im) skipped++;
            it.im = im; it.ib = im ? imgBox(im, 70, 40) : null;
            rows.push({ cells: [it], cw: w, h: it.lines.length * LH + 0.8 + (it.ib ? it.ib.h + 1 : 0) });
          });
        }
        return { x0: x0, rows: rows, h: rows.reduce(function (a, r) { return a + r.h; }, 0) };
      }
      function drawOpts(po, yt) {
        po.rows.forEach(function (r) {
          r.cells.forEach(function (it, ci) {
            var x = po.x0 + ci * r.cw, w = r.cw - 2, hh = (it.lines ? it.lines.length * LH : LH) + 0.4;
            if (it.c === 'ok') { fc(CL.okBg); dc(CL.ok); doc.setLineWidth(0.25); doc.roundedRect(x, yt, w, hh, 1, 1, 'FD'); }
            else if (it.c === 'bad') { fc(CL.badBg); dc(CL.bad); doc.setLineWidth(0.25); doc.roundedRect(x, yt, w, hh, 1, 1, 'FD'); }
            else if (it.c === 'key') { dc(CL.ok); doc.setLineWidth(0.35); doc.roundedRect(x, yt, w, hh, 1, 1, 'S'); }
            var st = it.c === 'off' ? 'normal' : 'bold', col = it.c === 'ok' || it.c === 'key' ? CL.ok : it.c === 'bad' ? CL.bad : CL.ink;
            F(st, SZ); tc(col);
            doc.text(it.kode, x + 1.2, yt + LH * 0.72 + 0.1);
            put(it.lines || [it.txt], x + 7, yt + 0.1, LH);
            if (it.im) { var iy = yt + it.lines.length * LH + 0.6; doc.addImage(it.im.data, 'JPEG', x + 7, iy, it.ib.w, it.ib.h); }
          });
          yt += r.h;
        });
      }

      function planBS(q) {
        var x0 = ML + 7, w = CW - 7, cK = 20, cJ = 24, cS = w - cK - cJ - 2, rows = [];
        (q.opsi || []).forEach(function (o) {
          var k = o.kunci ? 'B' : 'S', dp = o.dipilih || '';
          var ls = wrap(o.teks, cS - 2, 'normal', 10.5), im = o.gambar ? getImg(o.gambar) : null; if (o.gambar && !im) skipped++;
          var ib = im ? imgBox(im, 60, 35) : null;
          rows.push({ ls: ls, k: k, dp: dp, im: im, ib: ib, h: Math.max(ls.length * 4.8, 5) + 1.6 + (ib ? ib.h + 1 : 0), kode: o.kode });
        });
        return { x0: x0, w: w, cS: cS, cK: cK, cJ: cJ, rows: rows, h: 6 + rows.reduce(function (a, r) { return a + r.h; }, 0) };
      }
      function drawBS(pb, yt) {
        fc([238, 241, 246]); doc.rect(pb.x0, yt, pb.w - 2, 5.6, 'F');
        F('bold', 10); tc(CL.ink); doc.text('Pernyataan', pb.x0 + 2, yt + 4); doc.text('Kunci', pb.x0 + pb.cS + 2, yt + 4); doc.text('Jawaban siswa', pb.x0 + pb.cS + pb.cK + 2, yt + 4);
        yt += 6;
        pb.rows.forEach(function (r) {
          F('normal', 10.5); tc(CL.ink); put(r.ls, pb.x0 + 2, yt + 0.4, 4.8);
          if (r.im) doc.addImage(r.im.data, 'JPEG', pb.x0 + 2, yt + r.ls.length * 4.8 + 0.6, r.ib.w, r.ib.h);
          F('bold', 10.5); tc(CL.ok); doc.text(r.k === 'B' ? 'Benar' : 'Salah', pb.x0 + pb.cS + 2, yt + 4);
          var lab = r.dp === 'B' ? 'Benar' : r.dp === 'S' ? 'Salah' : '-';
          tc(!r.dp ? CL.mut : r.dp === r.k ? CL.ok : CL.bad);
          if (r.dp) { fc(r.dp === r.k ? CL.okBg : CL.badBg); doc.roundedRect(pb.x0 + pb.cS + pb.cK, yt, pb.cJ - 2, 5.6, 1, 1, 'F'); tc(r.dp === r.k ? CL.ok : CL.bad); }
          doc.text(lab, pb.x0 + pb.cS + pb.cK + 2, yt + 4);
          yt += r.h; dc(CL.line); doc.setLineWidth(0.2); doc.line(pb.x0, yt - 0.4, pb.x0 + pb.w - 2, yt - 0.4);
        });
      }

      /* teks beberapa baris yang boleh pindah halaman */
      function flow(ls, x, lh, st, sz, col) {
        F(st, sz); tc(col);
        ls.forEach(function (t) { addPageIf(lh); F(st, sz); tc(col); doc.text(t, x, y + lh * 0.72); y += lh; });
      }

      var seen = {}, STC = { BENAR: CL.ok, SALAH: CL.bad, KOSONG: CL.mut }, STL = { BENAR: 'BENAR', SALAH: 'SALAH', KOSONG: 'TIDAK DIJAWAB' };
      Q.forEach(function (q) {
        /* bacaan / stimulus (sekali, sebelum soal pertama yang memakainya) */
        var sm = q.stimulusId && ST[q.stimulusId];
        if (sm && !seen[q.stimulusId]) {
          seen[q.stimulusId] = 1;
          addPageIf(14);
          flow(wrap('Bacaan: ' + (sm.judul || ''), CW - 4, 'bold', 11), ML + 2, 5, 'bold', 11, CL.ink);
          flow(wrap(sm.teks, CW - 4, 'normal', 10.5), ML + 2, 4.8, 'normal', 10.5, CL.ink);
          var si = sm.gambar ? getImg(sm.gambar) : null; if (sm.gambar && !si) skipped++;
          if (si) { var sb = imgBox(si, 110, 70); addPageIf(sb.h + 2); doc.addImage(si.data, 'JPEG', ML + 2, y, sb.w, sb.h); y += sb.h + 2; }
          y += 3;
        }
        /* satu soal: keterangan, pertanyaan, gambar, pilihan */
        var ql = wrap(q.pertanyaan, CW - 7, 'normal', SZ), qim = q.gambar ? getImg(q.gambar) : null; if (q.gambar && !qim) skipped++;
        var qb = qim ? imgBox(qim, 100, 55) : null;
        var po = q.tipe === 'BS' ? planBS(q) : planOpts(q);
        var h = 4.6 + ql.length * LH + 1 + (qb ? qb.h + 2 : 0) + po.h + 1.5;
        if (h < PH - MT - MB) addPageIf(h); else addPageIf(30);
        var y0 = y, status = String(q.status || '').toUpperCase(), sc = STC[status] || CL.mut;
        var cap = [TIPE[q.tipe] || q.tipe || '', q.materi, q.ragu ? 'ditandai ragu-ragu' : ''].filter(Boolean).join(' · ');
        F('normal', 8); tc(CL.mut); doc.text(clean(cap), ML + 7, y + 3);
        F('bold', 8.5); tc(sc); doc.text(STL[status] || clean(status), PW - MR, y + 3, { align: 'right' });
        y += 4.6;
        F('normal', SZ); tc(CL.ink); doc.text(clean(String(q.no)) + '.', ML, y + LH * 0.72);
        put(ql, ML + 7, y, LH); y += ql.length * LH + 1;
        if (qb) { doc.addImage(qim.data, 'JPEG', ML + 7, y, qb.w, qb.h); y += qb.h + 2; }
        if (q.tipe === 'BS') drawBS(po, y); else drawOpts(po, y);
        y += po.h + 1.5;
        fc(sc); doc.rect(ML - 3.6, y0, 0.9, Math.min(y - y0 - 1, PH - MB - y0), 'F');   // garis warna di kiri soal
        if (q.pembahasan) {
          y += 0.5;
          flow(wrap('Pembahasan: ' + q.pembahasan, CW - 7, 'italic', 10), ML + 7, 4.4, 'italic', 10, [90, 80, 40]);
        }
        y += 5;
      });
      if (!Q.length) { F('italic', 11); tc(CL.mut); doc.text('Belum ada soal.', ML, y); }

      /* ---- footer di setiap halaman ---- */
      var n = doc.getNumberOfPages(), who = [clean(sw.nama || ''), clean(d.mapel || d.paket || '')].filter(Boolean).join(' · ');
      for (var p = 1; p <= n; p++) {
        doc.setPage(p); dc(CL.line); doc.setLineWidth(0.25); doc.line(ML, PH - 13, PW - MR, PH - 13);
        F('normal', 8.5); tc(CL.mut);
        doc.text('Lembar Hasil Ujian' + (who ? ' · ' + who : ''), ML, PH - 9);
        doc.text('Halaman ' + p + ' dari ' + n, PW - MR, PH - 9, { align: 'right' });
      }
      doc.save(namaFileLembar(d) + '.pdf');
      toast(skipped ? 'PDF tersimpan. ' + skipped + ' gambar tidak dapat dimuat dan dilewati.' : 'PDF tersimpan.');
    } catch (e) {
      console.error(e);
      toast('Gagal membuat PDF langsung, memakai cetak biasa.');
      try { printHtmlA4(lembarHtml(d, admin, '', true), true, namaFileLembar(d)); } catch (e2) { }
    }
  };
})();
