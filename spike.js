// THROWAWAY SPIKE. Not part of the app. Never merge this branch into main.
// Goal: find out what iPhone Safari and home-screen web apps really do.
// Results go to the experiment log (note 03), not into app code.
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

  // ---- environment
  function showEnv() {
    var lines = [
      'time: ' + new Date().toISOString(),
      'userAgent: ' + navigator.userAgent,
      'secureContext: ' + window.isSecureContext,
      '모드: ' + mode(),
      'url: ' + location.href,
      'getUserMedia 있음: ' + !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
      'storage.persist 있음: ' + !!(navigator.storage && navigator.storage.persist),
      'indexedDB 있음: ' + !!window.indexedDB
    ];
    $('envOut').textContent = lines.join('\n');
  }

  // ---- (a) file input
  function describeFile(f) {
    return f.name + ' | type=' + (f.type || '?') + ' | ' + mb(f.size) + ' (' + f.size + ' bytes)';
  }
  function onFile(label) {
    return function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) { log('(a) ' + label + ': 선택된 파일 없음'); return; }
      var info = describeFile(f);
      $('aOut').textContent = label + ': ' + info + '\n지금 사진 앱을 열어서 이 사진이 새로 생겼는지 확인하세요.';
      log('(a) ' + label + ': ' + info);
      $('aImg').src = URL.createObjectURL(f);
    };
  }
  $('fileMenu').addEventListener('change', onFile('메뉴 방식'));
  $('fileCapture').addEventListener('change', onFile('카메라 바로 방식'));

  // ---- (b) in-app camera
  var stream = null;
  var watchTimer = null;

  function stopCamera() {
    if (watchTimer) { clearInterval(watchTimer); watchTimer = null; }
    if (stream) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    $('v').srcObject = null;
    log('(b) 카메라 끔');
  }

  $('bStart').addEventListener('click', function () {
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
      log('(b) getUserMedia 없음');
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(function (s) {
        stream = s;
        var v = $('v');
        v.srcObject = s;
        var p = v.play();
        if (p && p.catch) {
          p.catch(function (e) { log('(b) video.play 실패: ' + e.name + ': ' + e.message); });
        }
        var track = s.getVideoTracks()[0];
        log('(b) 카메라 시작 (' + mode() + '): label=' + track.label + ', state=' + track.readyState +
          ', settings=' + JSON.stringify(track.getSettings()));
        ['ended', 'mute', 'unmute'].forEach(function (ev) {
          track.addEventListener(ev, function () { log('(b) track 이벤트: ' + ev); });
        });
        var n = 0;
        watchTimer = setInterval(function () {
          n++;
          log('(b) +' + (n * 10) + '초 state=' + track.readyState + ' muted=' + track.muted +
            ' 영상크기=' + v.videoWidth + 'x' + v.videoHeight);
          if (n >= 6) { clearInterval(watchTimer); watchTimer = null; }
        }, 10000);
      })
      .catch(function (e) { log('(b) 카메라 오류: ' + e.name + ': ' + e.message); });
  });

  $('bShot').addEventListener('click', function () {
    var v = $('v');
    if (!stream || !v.videoWidth) {
      log('(b) 찍기 실패: 카메라가 꺼져 있거나 영상 크기가 0');
      return;
    }
    var c = $('c');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    c.toBlob(function (blob) {
      if (!blob) { log('(b) toBlob 실패 (null)'); return; }
      log('(b) 찍기 성공: ' + c.width + 'x' + c.height + ', ' + blob.type + ', ' + mb(blob.size));
      $('bImg').src = URL.createObjectURL(blob);
      $('bOut').textContent = '찍은 사진: ' + c.width + 'x' + c.height + ', ' + mb(blob.size) +
        '\n사진 앱에 이 사진이 생기지 않았는지 확인하세요 (생기면 안 됨).';
    }, 'image/jpeg', 0.8);
  });

  $('bStop').addEventListener('click', stopCamera);

  // ---- (c) storage survival
  var db = null;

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

  function refreshC() {
    if (!db) { $('cOut').textContent = 'IndexedDB를 열지 못했습니다. 로그를 보세요.'; return Promise.resolve(); }
    var persistedP = (navigator.storage && navigator.storage.persisted) ? navigator.storage.persisted() : Promise.resolve('지원 안 함');
    var estimateP = (navigator.storage && navigator.storage.estimate) ? navigator.storage.estimate() : Promise.resolve(null);
    return Promise.all([getAll('visits'), getAll('blobs'), persistedP, estimateP]).then(function (r) {
      var visits = r[0], blobs = r[1], persisted = r[2], est = r[3];
      var total = blobs.reduce(function (s, b) { return s + (b.data ? b.data.size : 0); }, 0);
      var ls;
      try { ls = localStorage.getItem('spikeFirstSeen'); } catch (e) { ls = '(localStorage 오류: ' + e.name + ')'; }
      var lines = [
        '모드: ' + mode(),
        'IndexedDB 방문 기록 수: ' + visits.length,
        'IndexedDB 가장 오래된 기록: ' + (visits.length ? visits[0].at : '(없음)'),
        'localStorage 첫 방문 기록: ' + (ls || '(없음)'),
        'IndexedDB 블롭: ' + blobs.length + '개, 합계 ' + mb(total),
        'persisted(): ' + persisted,
        est ? 'storage.estimate: 사용 ' + mb(est.usage || 0) + ' / 한도 ' + mb(est.quota || 0) : 'storage.estimate: 지원 안 함',
        '최근 방문 5개: ' + visits.slice(-5).map(function (v) { return v.at; }).join(', ')
      ];
      $('cOut').textContent = lines.join('\n');
    });
  }

  $('cRefresh').addEventListener('click', function () {
    refreshC().catch(function (e) { log('(c) 새로고침 오류: ' + e.name + ': ' + e.message); });
  });

  $('cPersist').addEventListener('click', function () {
    if (!(navigator.storage && navigator.storage.persist)) { log('(c) persist 지원 안 함'); return; }
    navigator.storage.persist().then(function (ok) {
      log('(c) persist() 결과: ' + ok);
      return refreshC();
    }).catch(function (e) { log('(c) persist 오류: ' + e.name + ': ' + e.message); });
  });

  $('cBlob').addEventListener('click', function () {
    if (!db) { log('(c) DB가 열려 있지 않음'); return; }
    var blob = new Blob([new Uint8Array(1048576)], { type: 'application/octet-stream' });
    addRecord('blobs', { at: new Date().toISOString(), data: blob }).then(function () {
      log('(c) 1MB 블롭 저장 성공');
      return refreshC();
    }).catch(function (e) { log('(c) 블롭 저장 실패: ' + (e && e.name) + ': ' + (e && e.message)); });
  });

  $('cVerify').addEventListener('click', function () {
    if (!db) { log('(c) DB가 열려 있지 않음'); return; }
    getAll('blobs').then(function (blobs) {
      var bad = blobs.filter(function (b) { return !b.data || b.data.size !== 1048576; }).length;
      log('(c) 블롭 확인: ' + blobs.length + '개 중 크기가 다른 것 ' + bad + '개');
    }).catch(function (e) { log('(c) 확인 오류: ' + e.name + ': ' + e.message); });
  });

  // ---- copy results
  $('copy').addEventListener('click', function () {
    var text = $('envOut').textContent + '\n\n' + $('cOut').textContent + '\n\n--- 로그 ---\n' + logEl.textContent;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () { log('결과를 복사했습니다'); },
        function (e) { log('복사 실패: ' + e.message); }
      );
    } else {
      log('복사 기능이 없습니다. 화면을 캡처해서 공유하세요.');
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
    log('(c) indexedDB 없음');
    $('cOut').textContent = 'indexedDB 지원 안 함';
    return;
  }
  openDb().then(function (d) {
    db = d;
    return addRecord('visits', { at: new Date().toISOString(), standalone: isStandalone() });
  }).then(refreshC).then(function () {
    log('(c) 방문 기록 저장 완료');
  }).catch(function (e) {
    log('(c) IndexedDB 오류: ' + (e && e.name) + ': ' + (e && e.message));
    $('cOut').textContent = 'IndexedDB 오류. 로그를 보세요.';
  });
})();
