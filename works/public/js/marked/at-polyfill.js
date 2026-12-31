// Array/String.prototype.at() for older engines (e.g. Falkon / QtWebEngine 5.15 = Chrome 87);
// marked >= 12 uses .at()
(function(){
   function at(n){ n = Math.trunc(n) || 0; if (n < 0) n += this.length; return (n < 0 || n >= this.length) ? undefined : this[n]; }
   [Array, String].forEach(function(C){
      if (!C.prototype.at) Object.defineProperty(C.prototype, 'at', { value: at, writable: true, configurable: true });
   });
})();
