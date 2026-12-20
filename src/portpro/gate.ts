import "server-only";

import { createHash } from "node:crypto";

const STYLE = `
@font-face{font-family:Geist;font-weight:400 600;font-display:swap;src:url(data:font/woff2;base64,__FONT__) format("woff2")}
*{box-sizing:border-box;margin:0}
html{-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%;color-scheme:light}
body{min-height:100vh;min-height:100svh;display:grid;place-items:center;padding:32px 24px;font:400 16px/24px Geist,system-ui,sans-serif;color:#0f1d3a;background:linear-gradient(180deg,#fff,#f5f8ff 21%,#e9f0ff 62%,#f4f8ff) fixed}
main{width:100%;max-width:360px}
svg{display:block}
.mark{display:grid;place-items:center;width:48px;height:48px;margin-bottom:24px;border-radius:14px;color:#2f6bff;background:#fff;box-shadow:0 0 0 1px rgba(15,29,58,.07),0 1px 2px rgba(15,29,58,.06),0 10px 24px -8px rgba(47,107,255,.28)}
h1{font-size:28px;line-height:34px;font-weight:600;letter-spacing:-.025em}
p{margin-top:8px;color:#56607a;text-wrap:pretty}
form{margin-top:28px}
label{display:block;margin-bottom:8px;font-size:14px;line-height:20px;font-weight:500}
.field{position:relative}
input{width:100%;height:48px;padding:0 72px 0 14px;border:1px solid #7f8aa3;border-radius:12px;font:inherit;color:inherit;background:#fff;outline:0;transition:border-color .15s,box-shadow .15s}
input:focus{border-color:#2f6bff;box-shadow:0 0 0 3px rgba(47,107,255,.2)}
input[aria-invalid=true]{border-color:#c62f3b}
input[aria-invalid=true]:focus{box-shadow:0 0 0 3px rgba(198,47,59,.16)}
.show{position:absolute;top:6px;right:6px;height:36px;padding:0 10px;border:0;border-radius:8px;font:500 14px/20px Geist,system-ui,sans-serif;color:#56607a;background:transparent;cursor:pointer}
.show:hover{color:#0f1d3a;background:#f0f4fc}
.error{margin-top:8px;font-size:14px;line-height:20px;color:#b3242f}
.go{width:100%;height:48px;margin-top:16px;border:0;border-radius:12px;font:500 16px/24px Geist,system-ui,sans-serif;color:#fff;background:#2863f5;cursor:pointer;transition:background .15s}
.go:hover{background:#1c52da}
.go:disabled{opacity:.7;cursor:default}
button:focus-visible{outline:2px solid #2f6bff;outline-offset:2px}
@media (forced-colors:active){button{border:1px solid ButtonText!important}input:focus{outline:2px solid Highlight}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

const SCRIPT = `
const f=document.forms[0],i=f.password,s=f.querySelector('.show'),g=f.querySelector('.go');
const ready=()=>{g.disabled=false;g.textContent='Open preview'};
s.hidden=false;
s.onclick=()=>{const on=i.type==='password';i.type=on?'text':'password';s.textContent=on?'Hide':'Show';s.setAttribute('aria-label',on?'Hide password':'Show password');i.focus()};
f.onsubmit=()=>{i.type='password';g.disabled=true;g.textContent='Opening…';setTimeout(ready,8000)};
addEventListener('pageshow',ready);
`;

const sha = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

export function gate(font: string, error?: string) {
  const style = STYLE.replace("__FONT__", font);
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Private preview</title><link rel="icon" href="data:,"><style>${style}</style></head>
<body><main>
<div class="mark"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg></div>
<h1>This preview is private</h1>
<p>Enter the password you were given to open it.</p>
<form method="post">
<label for="password">Password</label>
<div class="field"><input id="password" name="password" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="200" required autofocus${error ? ' aria-invalid="true" aria-describedby="error"' : ""}><button class="show" type="button" aria-controls="password" aria-label="Show password" hidden>Show</button></div>
${error ? `<p class="error" id="error" role="alert">${error}</p>` : ""}
<button class="go" type="submit">Open preview</button>
</form>
</main><script>${SCRIPT}</script></body></html>`;
  const csp = `default-src 'none'; style-src ${sha(style)}; script-src ${sha(SCRIPT)}; font-src data:; img-src data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;
  return { html, csp };
}
