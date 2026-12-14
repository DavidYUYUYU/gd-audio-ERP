// 這兩個值都可以公開（不是密碼），部署時填入即可。
window.GD_CONFIG = {
  // Apps Script 部署後的「網頁應用程式」網址，結尾是 /exec
  API_URL: 'https://script.google.com/macros/s/請填入你的部署ID/exec',
  // Google 登入用戶端 ID（沿用訂貨平台那一組）
  CLIENT_ID: '請填入.apps.googleusercontent.com',
  // 閒置多久自動登出（小時）
  IDLE_HOURS: 8
};
