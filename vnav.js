/* Veridian site menu for pages outside the main page (Heartspace): same navy side panel, amber edge and serif type as veridian.lk.
   Call VNav.draw("quiet-room") on load. */
(function () {
  var css =
    '.vn-side{position:fixed;left:0;top:0;bottom:0;width:272px;z-index:60;background:#0e2547;color:#fff;display:flex;flex-direction:column;overflow-y:auto;border-right:4px solid #FDBA1E;transition:transform .3s ease}' +
    '.vn-brand{display:flex;align-items:center;gap:12px;text-decoration:none;color:#fff;padding:22px 20px 18px;border-bottom:1px solid rgba(255,255,255,.14)}' +
    '.vn-brand img{height:48px;width:auto;flex:none}.vn-brand b{display:block;font:600 21px/1.1 "Times New Roman",Times,serif;letter-spacing:.06em}' +
    '.vn-brand small{display:block;font:11px/1.3 "Times New Roman",Times,serif;letter-spacing:.16em;color:#cfd8ea;margin-top:4px}' +
    '.vn-menu{list-style:none;margin:0;padding:8px 0;flex:1}.vn-menu ul{list-style:none;margin:0;padding:0}.vn-menu>li{border-bottom:1px solid rgba(255,255,255,.08)}' +
    '.vn-menu a,.vn-menu button{display:flex;align-items:center;justify-content:space-between;width:100%;min-height:48px;padding:0 20px;text-decoration:none;color:#e7ecf5;font:600 16px "Times New Roman",Times,serif;background:none;border:0;cursor:pointer;text-align:left;box-sizing:border-box}' +
    '.vn-menu a:hover,.vn-menu button:hover{background:rgba(255,255,255,.07);color:#fff}' +
    '.vn-menu button::after{content:"";width:8px;height:8px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);transition:transform .25s;margin-left:10px;flex:none}' +
    '.vn-menu li.open>button::after{transform:rotate(-135deg)}.vn-menu li.open>button{color:#FDBA1E}' +
    '.vn-g{display:flex;flex-direction:column;line-height:1.25;padding:6px 0}.vn-g small{font-size:.85em;opacity:.85}' +
    '.vn-sub{display:none;background:rgba(0,0,0,.14);padding-bottom:8px!important}.vn-menu li.open>.vn-sub{display:block}' +
    '.vn-sub a{min-height:42px;padding-left:36px;font-weight:500;font-size:15px;color:#cfd8ea}' +
    '.vn-menu a.on{color:#FDBA1E;background:rgba(255,255,255,.08);box-shadow:inset 4px 0 0 #FDBA1E}' +
    '.vn-new{margin-left:8px;padding:2px 7px;border-radius:99px;background:#FDBA1E;color:#153462;font:700 10px/1.4 system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase}' +
    '.vn-mini{padding:16px 20px 22px;font:12.5px/1.7 system-ui,sans-serif;color:#cfd8ea;border-top:1px solid rgba(255,255,255,.14)}' +
    '.vn-shade{display:none;position:fixed;inset:0;z-index:55;background:rgba(5,12,25,.5);border:0;padding:0}' +
    '.vn-top{display:none}body{padding-left:272px}' +
    '@media(max-width:999px){body{padding-left:0}.vn-side{transform:translateX(-105%);width:min(86vw,320px)}' +
    'body.vn-open .vn-side{transform:none;box-shadow:8px 0 30px rgba(0,0,0,.35)}body.vn-open .vn-shade{display:block}' +
    '.vn-top{display:flex;position:sticky;top:0;z-index:50;align-items:center;justify-content:space-between;gap:12px;background:#153462;color:#fff;padding:8px max(4vw,14px);border-bottom:4px solid #FDBA1E}' +
    '.vn-top .vn-brand{padding:0;border:0}.vn-top .vn-brand img{height:38px}.vn-top .vn-brand b{font-size:18px}' +
    '.vn-btn{display:flex;align-items:center;gap:8px;background:none;border:1px solid rgba(255,255,255,.55);color:#fff;font:600 15px "Times New Roman",Times,serif;padding:0 14px;border-radius:4px;min-height:44px;cursor:pointer}' +
    '.vn-btn span{display:block;width:18px;height:2px;background:#fff;box-shadow:0 6px 0 #fff,0 -6px 0 #fff}}';
  function a(href, text, key, on) { return '<li><a href="' + href + '"' + (key && key === on ? ' class="on" aria-current="page"' : '') + '>' + text + '</a></li>'; }
  window.VNav = {
    draw: function (on) {
      var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
      var side = document.createElement("aside"); side.className = "vn-side"; side.id = "vn-side"; side.setAttribute("aria-label", "Site menu");
      side.innerHTML =
        '<a class="vn-brand" href="/"><img src="/img/mark.png" alt="Veridian logo"><span><b>VERIDIAN</b><small>ACADEMY · CONSULTANTS</small></span></a>' +
        '<nav><ul class="vn-menu">' +
        '<li><button aria-expanded="false"><span class="vn-g"><b>Veridian Academy</b><small>for Skill Enhancement</small></span></button><ul class="vn-sub">' +
        a("/#home", "Home") + a("/#about", "About us") + a("/#courses", "Courses &amp; workshops") + a("/#services", "Online services") + a("/#contact", "Academy contact") + '</ul></li>' +
        '<li><button aria-expanded="false"><span class="vn-g"><b>Veridian Consultants</b></span></button><ul class="vn-sub">' +
        a("/#consultancy", "Overview") + a("/#c-about", "About the company") + a("/#c-projects", "Projects") + a("/#c-contact", "Consultants contact") + '</ul></li>' +
        a("/#founder", "Founder") + a("/#community", "Community projects") +
        '<li><a href="/heartspace"' + (on === "quiet-room" ? ' class="on" aria-current="page"' : '') + '>Heartspace<span class="vn-new">New</span></a></li>' +
        a("/school", "Zaytoun School") +
        '<li><a href="/mylife"' + (on === "mylife" ? ' class="on" aria-current="page"' : '') + '>My Life<span class="vn-new">New</span></a></li>' +
        '<li><button aria-expanded="false">E-Learning</button><ul class="vn-sub">' + a("/#courses", "Online courses") + a("/#adult-learning", "Computer &amp; English for adults") + a("/#ebooks", "E-books") + '</ul></li>' +
        a("/#contact", "Contact us") +
        '</ul></nav><div class="vn-mini">+94 76 171 8171<br>+94 11 228 5097<br>veridian@sltnet.lk<br><a href="/heartspace/staff" style="color:inherit;opacity:.8">Staff login</a></div>';
      var shade = document.createElement("button"); shade.className = "vn-shade"; shade.tabIndex = -1; shade.setAttribute("aria-label", "Close menu");
      var top = document.createElement("div"); top.className = "vn-top";
      top.innerHTML = '<a class="vn-brand" href="/"><img src="/img/mark.png" alt="Veridian logo"><b>VERIDIAN</b></a><button class="vn-btn" id="vn-btn" aria-expanded="false" aria-controls="vn-side"><span></span>Menu</button>';
      var b = document.body; b.insertBefore(top, b.firstChild); b.insertBefore(shade, b.firstChild); b.insertBefore(side, b.firstChild);
      function close() { b.classList.remove("vn-open"); document.getElementById("vn-btn").setAttribute("aria-expanded", "false"); }
      document.getElementById("vn-btn").addEventListener("click", function () { this.setAttribute("aria-expanded", b.classList.toggle("vn-open")); });
      shade.addEventListener("click", close);
      document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
      side.addEventListener("click", function (e) {
        var g = e.target.closest("button"); if (g) { var li = g.parentElement; g.setAttribute("aria-expanded", li.classList.toggle("open")); return; }
        if (e.target.closest("a")) close();
      });
    }
  };
})();
