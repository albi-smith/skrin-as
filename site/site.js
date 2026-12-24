/* What several pages share. Every page reads fine without it. */
(function(){
  var html=document.documentElement;
  /* a row of the formats table opens its reason */
  document.querySelectorAll(".spec .r").forEach(function(r){
    var b=r.querySelector("button"), x=r.nextElementSibling;
    function set(on){b.setAttribute("aria-expanded",on);x.classList.toggle("open",on)}
    set(false);
    r.addEventListener("click",function(){
      var on=b.getAttribute("aria-expanded")!=="true";
      r.parentNode.querySelectorAll(".r button[aria-expanded=true]").forEach(function(o){if(o!==b)o.click()});
      set(on);
    });
    if(location.hash==="#"+r.id)set(true);
  });
  /* the phone menu closes when you press outside it, or Escape */
  var m=document.querySelector(".menu");
  if(m){
    document.addEventListener("click",function(e){if(!m.contains(e.target))m.open=false});
    document.addEventListener("keydown",function(e){if(e.key==="Escape"&&m.open){m.open=false;m.querySelector("summary").focus()}});
  }
  /* download.html: your system first. Phones never get a file, only the link */
  var ua=navigator.userAgent||"", phone=/iPhone|iPad|iPod/i.test(ua)||(/Android/i.test(ua)&&/Mobile/i.test(ua));
  var os=phone?"phone":/Android/i.test(ua)?"android":/Windows/i.test(ua)?"windows":/Linux|X11/i.test(ua)?"linux":"";
  if(os)html.setAttribute("data-os",os);
  var copy=document.getElementById("copylink"), link="https://skrin.org/download.html";
  if(copy)copy.addEventListener("click",function(){
    function said(ok){document.getElementById("copied").textContent=ok?"Copied. Paste it in a message to yourself, or in a shared note: "+link:"Could not copy it here. The address is "+link}
    if(navigator.clipboard)navigator.clipboard.writeText(link).then(function(){said(true)},function(){said(false)});
    else said(false);
  });
})();
