// Factory for mock ctx objects.  Override specific fields per test.
export function makeCtx(overrides = {}) {
   return {
      lang:        'de',
      docdir:      'test.doc',
      docfile:     '_wiki.html',
      url:         '/coop/works/de/wikipage/test.doc/_wiki.html',
      params:      {},
      session: {
         userid:     1234,
         fullname:   'Test User',
         groups:     ['1234', '2005000'],
         privileges: ['content_admin', 'group_admin'],
      },
      sid:         'test-sid-0000',
      permissions: 0xFFFF,
      skin:        'skin.site',
      fragments:   {},
      redirect:    null,
      ...overrides,
   };
}

export function makeAnonCtx(overrides = {}) {
   return makeCtx({ session: null, permissions: 0, ...overrides });
}
