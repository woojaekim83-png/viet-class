// PWA 설치·사용 집계 (Google Analytics 4, 개인정보 수집 없음)
// - pwa_install : 앱을 설치한 순간 (Android·PC 크롬/엣지. iPhone은 설치 순간을 알 수 없음)
// - pwa_launch  : 홈 화면에 설치된 앱으로 열었을 때 (iPhone 포함, 기기당 하루 1회)
// GA4에서 app_name(맞춤 측정기준)으로 앱을 나눠 봄. 세 앱 공통 측정 ID.
(function () {
  var GA_ID = 'G-4HM4ZZ7DDJ';
  var APP_NAME = 'naejeong';
  try {
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { dataLayer.push(arguments); };
    var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    gtag('js', new Date());
    gtag('config', GA_ID, {
      app_name: APP_NAME,
      display_mode: standalone ? 'standalone' : 'browser',
      allow_google_signals: false,
      allow_ad_personalization_signals: false
    });
    window.addEventListener('appinstalled', function () {
      gtag('event', 'pwa_install', { app_name: APP_NAME });
    });
    if (standalone) {
      var key = 'pwa_launch_day:' + APP_NAME;
      var today = new Date().toISOString().slice(0, 10);
      var last = null;
      try { last = localStorage.getItem(key); } catch (e) {}
      if (last !== today) {
        gtag('event', 'pwa_launch', { app_name: APP_NAME });
        try { localStorage.setItem(key, today); } catch (e) {}
      }
    }
  } catch (e) {}
})();
