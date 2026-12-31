// Parse processor argument strings of the form:
//   -key value -key2 $(urlparam) -key3 @urlparam -flag
//   -key=value -key="value with spaces"   (alternative assignment form)
// Equivalent to Tcl's SetOptions.
// urlParams: dict from URL query string (for $(param) and @param substitution).
//
// $(param) / @param are replaced only inside values, after the string has been
// split into arguments: a URL value is always one value, it can never add
// arguments ("x -columns pw") or turn into a key or flag.

const SUBST = /\$\(([^)]+)\)|(?<!\w)@([a-zA-Z_][a-zA-Z0-9_]*)/g;

function substitute(value, urlParams) {
   return value.replace(SUBST, (_, a, b) => {
      const v = urlParams[a ?? b];
      return v == null ? '' : String(v);
   });
}

export function parseArgs(argsStr, urlParams = {}) {
   if (!argsStr) return {};
   urlParams ??= {};

   // Tokenize: honour quoted strings; -key=value becomes a ready { key, value } pair
   const tokens = [];
   const re = /(-[A-Za-z_][\w.-]*)=(?:"([^"]*)"|'([^']*)'|(\S*))|(?:"([^"]*)")|(?:'([^']*)')|(\S+)/g;
   let m;
   while ((m = re.exec(argsStr)) !== null) {
      if (m[1]) tokens.push({ key: m[1].slice(1), value: m[2] ?? m[3] ?? m[4] });
      else      tokens.push(m[5] ?? m[6] ?? m[7]);
   }

   const opts = {};
   for (let i = 0; i < tokens.length; i++) {
      if (typeof tokens[i] === 'object') {
         opts[tokens[i].key] = substitute(tokens[i].value, urlParams);
      } else if (tokens[i].startsWith('-')) {
         const key     = tokens[i].slice(1);
         const nextTok = tokens[i + 1];
         if (typeof nextTok === 'string' && !nextTok.startsWith('-')) {
            opts[key] = substitute(nextTok, urlParams);
            i++;
         } else {
            opts[key] = '';
         }
      } else {
         opts[tokens[i]] = true;   // bare flag
      }
   }
   return opts;
}
