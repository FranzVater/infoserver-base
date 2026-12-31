// ESM loader: substitutes lib/db.js and lib/config.js with test mocks.
// Usage: node --experimental-loader ./test/helpers/loader.mjs --test ...

const HERE = new URL('.', import.meta.url).href;

const MOCKS = {
   '/lib/db.js':     `${HERE}db-mock.js`,
   '/lib/config.js': `${HERE}config-mock.js`,
};

export async function resolve(specifier, context, nextResolve) {
   const result = await nextResolve(specifier, context);
   for (const [suffix, mockUrl] of Object.entries(MOCKS)) {
      if (result.url.endsWith(suffix)) {
         return { url: mockUrl, shortCircuit: true };
      }
   }
   return result;
}
