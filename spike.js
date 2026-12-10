// THROWAWAY SPIKE. Not part of the app. Never merge this branch into main.
// Goal: find out what iPhone Safari and home-screen web apps really do.
// Results go to the experiment report (note 05), not into app code.
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var logEl = $('log');

  function log(msg) {
    var t = new Date().toISOString().slice(11, 19);
    logEl.textContent += t + ' ' + msg + '\n';
  }
  function isStandalone() {
    return window.navigator.standalone === true ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  }
  function mode() { return isStandalone() ? '홈 화면 앱' : 'Safari 탭'; }
  function mb(n) { return (n / 1048576).toFixed(2) + ' MB'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(d, n) { return new Date(d.getTime() + n * 86400000); }

  // ---- environment
  function envText() {
    return [
      'time: ' + new Date().toISOString(),
      'userAgent: ' + navigator.userAgent,
      'secureContext: ' + window.isSecureContext,
      '모드: ' + mode(),
      'url: ' + location.href,
      'getUserMedia 있음: ' + !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
      'storage.persist 있음: ' + !!(navigator.storage && navigator.storage.persist),
      'indexedDB 있음: ' + !!window.indexedDB
    ].join('\n');
  }
  function showEnv() {
    $('envOut').textContent = envText();
    $('modeBanner').textContent = isStandalone()
      ? '지금: 홈 화면 앱으로 열림 ✅'
      : '지금: Safari 탭으로 열림 (③에서 홈 화면 앱으로 다시 해 봅니다)';
  }

  // ---- answers (button taps)
  var answers = {};
  try { answers = JSON.parse(localStorage.getItem('spikeAnswers') || '{}'); } catch (e) { answers = {}; }
  function saveAnswers() {
    try { localStorage.setItem('spikeAnswers', JSON.stringify(answers)); } catch (e) { /* ignore */ }
  }
  function ask(key) { $('ask-' + key).hidden = false; }
  document.addEventListener('click', function (e) {
    var el = e.target;
    if (!el || el.className !== 'ans') { return; }
    var key = el.getAttribute('data-key');
    var v = el.getAttribute('data-v');
    answers[key + '|' + mode()] = { v: v, at: new Date().toISOString() };
    saveAnswers();
    log('답변: ' + key + ' [' + mode() + '] = ' + v);
    $('ask-' + key).hidden = true;
  });

  // ---- ① file input
  $('fileMenu').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0];
    if (!f) { log('① 선택된 파일 없음'); return; }
    var info = f.name + ' | 형식=' + (f.type || '?') + ' | ' + mb(f.size) + ' (' + f.size + ' bytes)';
    $('aOut').textContent = '받은 사진: ' + info;
    $('aOut').hidden = false;
    $('aImg').src = URL.createObjectURL(f);
    $('aImg').hidden = false;
    log('① 받은 사진 (' + mode() + '): ' + info);
    ask('a');
  });

  // ---- ② in-app camera
  var stream = null;
  var watchTimer = null;
  var askTimer = null;

  function stopCamera() {
    if (watchTimer) { clearInterval(watchTimer); watchTimer = null; }
    if (askTimer) { clearTimeout(askTimer); askTimer = null; }
    if (stream) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    $('v').srcObject = null;
    log('② 카메라 끔');
  }

  $('bStart').addEventListener('click', function () {
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
      log('② getUserMedia 없음');
      $('bOut').textContent = '이 화면에서는 앱 안 카메라를 쓸 수 없습니다 (getUserMedia 없음).';
      $('bOut').hidden = false;
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then(function (s) {
        stream = s;
        var v = $('v');
        v.srcObject = s;
        var p = v.play();
        if (p && p.catch) {
          p.catch(function (e) { log('② video.play 실패: ' + e.name + ': ' + e.message); });
        }
        var track = s.getVideoTracks()[0];
        log('② 카메라 시작 (' + mode() + '): label=' + track.label + ', state=' + track.readyState +
          ', settings=' + JSON.stringify(track.getSettings()));
        ['ended', 'mute', 'unmute'].forEach(function (ev) {
          track.addEventListener(ev, function () { log('② track 이벤트: ' + ev); });
        });
        var n = 0;
        watchTimer = setInterval(function () {
          n++;
          log('② +' + (n * 10) + '초 state=' + track.readyState + ' muted=' + track.muted +
            ' 영상크기=' + v.videoWidth + 'x' + v.videoHeight);
          if (n >= 6) { clearInterval(watchTimer); watchTimer = null; }
        }, 10000);
        if (askTimer) { clearTimeout(askTimer); }
        askTimer = setTimeout(function () {
          log('② 1분 경과: state=' + track.readyState + ' muted=' + track.muted);
          ask('c');
        }, 60000);
      })
      .catch(function (e) {
        log('② 카메라 오류: ' + e.name + ': ' + e.message);
        $('bOut').textContent = '카메라를 켜지 못했습니다: ' + e.name + ': ' + e.message;
        $('bOut').hidden = false;
      });
  });

  $('bShot').addEventListener('click', function () {
    var v = $('v');
    if (!stream || !v.videoWidth) {
      log('② 찍기 실패: 카메라가 꺼져 있거나 영상 크기가 0');
      $('bOut').textContent = '찍지 못했습니다. 먼저 "카메라 켜기"를 눌러 영상이 보여야 합니다.';
      $('bOut').hidden = false;
      return;
    }
    var c = $('c');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    c.toBlob(function (blob) {
      if (!blob) { log('② toBlob 실패 (null)'); return; }
      log('② 찍기 성공 (' + mode() + '): ' + c.width + 'x' + c.height + ', ' + blob.type + ', ' + mb(blob.size));
      $('bImg').src = URL.createObjectURL(blob);
      $('bImg').hidden = false;
      $('bOut').textContent = '찍은 사진: ' + c.width + 'x' + c.height + ', ' + mb(blob.size);
      $('bOut').hidden = false;
      ask('b');
    }, 'image/jpeg', 0.8);
  });

  $('bStop').addEventListener('click', stopCamera);

  // ---- storage survival (automatic)
  var db = null;
  var persistAsked = false;
  var persistResult = '(요청 전)';

  function openDb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open('spike', 1);
      req.onupgradeneeded = function () {
        var d = req.result;
        d.createObjectStore('visits', { keyPath: 'id', autoIncrement: true });
        d.createObjectStore('blobs', { keyPath: 'id', autoIncrement: true });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function addRecord(store, value) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).add(value);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error); };
    });
  }

  function getAll(store) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(store, 'readonly');
      var req = tx.objectStore(store).getAll();
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function ensurePersist() {
    if (persistAsked) { return; }
    persistAsked = true;
    if (!(navigator.storage && navigator.storage.persist)) {
      persistResult = '지원 안 함';
      return;
    }
    navigator.storage.persist().then(function (ok) {
      persistResult = String(ok);
      log('영구 저장 요청(persist) 결과: ' + ok);
      refreshStatus();
    }).catch(function (e) {
      persistResult = '오류 ' + e.name;
      log('persist 오류: ' + e.name + ': ' + e.message);
    });
  }
  // ask again on the first tap too, in case the browser wants a user gesture
  document.addEventListener('click', function once() {
    document.removeEventListener('click', once);
    persistAsked = false;
    ensurePersist();
  });

  function refreshStatus() {
    if (!db) { $('cOut').textContent = 'IndexedDB를 열지 못했습니다. 로그를 보세요.'; return Promise.resolve(); }
    var persistedP = (navigator.storage && navigator.storage.persisted) ? navigator.storage.persisted() : Promise.resolve('지원 안 함');
    var estimateP = (navigator.storage && navigator.storage.estimate) ? navigator.storage.estimate() : Promise.resolve(null);
    return Promise.all([getAll('visits'), getAll('blobs'), persistedP, estimateP]).then(function (r) {
      var visits = r[0], blobs = r[1], persisted = r[2], est = r[3];
      var badBlobs = blobs.filter(function (b) { return !b.data || b.data.size !== 1048576; }).length;
      var ls = null;
      try { ls = localStorage.getItem('spikeFirstSeen'); } catch (e) { ls = null; }
      var lines = [];
      lines.push('모드: ' + mode());
      if (visits.length <= 1) {
        lines.push('결과: 이 모드에서 처음 열었습니다.');
        lines.push('※ 이전에 이 모드로 열어 본 적이 있다면 저장 데이터가 사라진 것입니다. 그렇다고 채팅에 알려 주세요.');
      } else {
        lines.push('결과: ' + visits.length + '번째로 열었습니다. 저장된 기록이 남아 있습니다.');
      }
      var first = visits.length ? new Date(visits[0].at) : new Date();
      var last = visits.length ? new Date(visits[visits.length - 1].at) : new Date();
      lines.push('처음 연 날짜: ' + ymd(first));
      lines.push('이번에 연 날짜(이 모드를 마지막으로 연 날): ' + ymd(last));
      lines.push('다시 열어 볼 날짜: ' + ymd(addDays(last, 8)) + ' 이후 (이번에 연 날부터 8일 뒤)');
      lines.push('그날 열어 본 뒤에는 다시 그날부터 8일 뒤에 한 번 더 여세요.');
      lines.push('그 사이에는 이 페이지를 열지 마세요. 중간에 열면 시험이 흐려집니다. Safari 탭과 홈 화면 앱은 각각 따로 셉니다.');
      lines.push('--- 자세한 값 ---');
      lines.push('IndexedDB 방문 기록 수: ' + visits.length);
      lines.push('IndexedDB 가장 오래된 기록: ' + (visits.length ? visits[0].at : '(없음)'));
      lines.push('localStorage 첫 방문 기록: ' + (ls || '(없음)'));
      lines.push('1MB 데이터: ' + blobs.length + '개, 합계 ' + mb(blobs.reduce(function (s, b) { return s + (b.data ? b.data.size : 0); }, 0)) + ', 크기가 다른 것 ' + badBlobs + '개');
      lines.push('영구 저장 요청 결과(persist): ' + persistResult + ' / 지금 persisted(): ' + persisted);
      lines.push(est ? 'storage.estimate: 사용 ' + mb(est.usage || 0) + ' / 한도 ' + mb(est.quota || 0) : 'storage.estimate: 지원 안 함');
      if (ls && visits.length && new Date(visits[0].at).getTime() - new Date(ls).getTime() > 60000) {
        lines.push('⚠ localStorage에는 더 오래된 기록이 있는데 IndexedDB 기록은 새로 시작됨 → IndexedDB가 지워진 것 같습니다.');
      }
      if (!ls && visits.length > 1) {
        lines.push('⚠ IndexedDB 기록은 있는데 localStorage 기록이 없음 → localStorage가 지워진 것 같습니다.');
      }
      $('cOut').textContent = lines.join('\n');
    });
  }

  // ---- result
  function buildResult() {
    var names = {
      a: '① 사진 선택창: 사진 앱에 새 사진이 생겼나',
      b: '② 앱 안 카메라: 사진 앱에 새 사진이 생겼나',
      c: '② 카메라 1분: 멈추거나 검게 됐나'
    };
    var lines = ['== 환경 ==', envText(), '', '== 답변 =='];
    ['a', 'b', 'c'].forEach(function (k) {
      var found = false;
      Object.keys(answers).forEach(function (kk) {
        if (kk.indexOf(k + '|') === 0) {
          found = true;
          lines.push(names[k] + ' [' + kk.split('|')[1] + '] → ' + answers[kk].v + ' (' + answers[kk].at + ')');
        }
      });
      if (!found) { lines.push(names[k] + ' → (답 없음)'); }
    });
    lines.push('', '== 저장 확인 ==', $('cOut').textContent, '', '== 로그 ==', logEl.textContent);
    return lines.join('\n');
  }
  $('copy').addEventListener('click', function () {
    var text = buildResult();
    var msg = $('copyMsg');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () { msg.textContent = '복사했습니다. 채팅에 붙여넣으세요.'; log('결과 복사함'); },
        function (e) { msg.textContent = '복사에 실패했습니다. 화면을 캡처해서 보내 주세요.'; log('복사 실패: ' + e.message); }
      );
    } else {
      msg.textContent = '복사 기능이 없습니다. 화면을 캡처해서 보내 주세요.';
    }
  });

  // ---- start
  showEnv();
  log('페이지 열림 (' + mode() + ')');
  try {
    if (!localStorage.getItem('spikeFirstSeen')) {
      localStorage.setItem('spikeFirstSeen', new Date().toISOString());
    }
  } catch (e) {
    log('localStorage 오류: ' + e.name);
  }
  if (!window.indexedDB) {
    log('indexedDB 없음');
    $('cOut').textContent = 'indexedDB를 쓸 수 없습니다.';
    return;
  }
  openDb().then(function (d) {
    db = d;
    return addRecord('visits', { at: new Date().toISOString(), standalone: isStandalone() });
  }).then(function () {
    return getAll('blobs');
  }).then(function (blobs) {
    if (blobs.length === 0) {
      return addRecord('blobs', { at: new Date().toISOString(), data: new Blob([new Uint8Array(1048576)], { type: 'application/octet-stream' }) })
        .then(function () { log('1MB 데이터 첫 저장 성공'); });
    }
    return null;
  }).then(function () {
    ensurePersist();
    return refreshStatus();
  }).then(function () {
    log('저장 확인 완료');
  }).catch(function (e) {
    log('저장 오류: ' + (e && e.name) + ': ' + (e && e.message));
    $('cOut').textContent = '저장 오류가 났습니다. 로그를 보세요.';
  });
})();
