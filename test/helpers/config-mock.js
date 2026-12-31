// Mock for lib/config.js — used in tests to avoid reading server.ini.
export const config = {
   instanceDir:   '/home/portal/coop.example',
   serverIni:     '/dev/null',
   workbase:      '/home/portal/coop.example/works/content',
   ncSyncScript:  '/dev/null',
   pWSalt:        '00000000000000000000000000000000',
   adminAccounts: '2005000',
   thisDomain:    'localhost',
   ownerAccount:  '2005000',
   superPass:     'test-superpass',
   noauthToken:   'test-noauth',
};
