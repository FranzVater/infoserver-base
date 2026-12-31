

// Compute window dimensions and send to server session
function SendWindowSizes() {
   var req = new XMLHttpRequest();

   var sw = window.screen.width;
   var sh = window.screen.height;
   var ow = window.outerWidth;
   var oh = window.outerHeight;
   var iw = window.innerWidth;
   var ih = window.innerHeight;
   var url = window.location.href.split('?').shift();
   const pattern = /^(.+)\/([^/]+)$/;
   let match = pattern.exec(url);
   if (match) {
      // following line only for documentation: ask for current setting (can be combined with SetSessionVar)
      // let newurl = match[1] + '/sessioncontrol.html' + '?GetSessionVars=WindowInnerWidth,WindowInnerHeight'
      
      // set screen and window sizes
      let newurl = match[1] + '/sessioncontrol.html?ScreenWidth=' + sw + '&ScreenHeight=' + sh + '&WindowOuterWidth=' + ow + '&WindowOuterHeight=' + oh + '&WindowInnerWidth=' + iw + '&WindowInnerHeight=' + ih + '&SetSessionVar=1' 
      req.open("get", newurl, true) ;
      req.onreadystatechange = checkresponse;
      req.send();
   } else {
      alert('no match');
   }
}

function checkresponse () {
  if (this.readyState == 4 && this.status == 200) {
//    alert(this.responseText);
//    document.getElementById("demo").innerHTML = this.responseText;
  }
}
