// Настройки кабинета. Пока адрес Supabase пуст, кабинет работает в демо-режиме.
window.NH_CONFIG = {
  supabaseUrl: '',          // https://<проект>.supabase.co или адрес сервера клиники
  supabaseAnonKey: '',      // публичный ключ (anon), не секретный
  google: false,            // true после настройки входа через Google в Supabase
  telegramBot: '',          // имя бота без @, например NeyrohelpBot
  paymeMerchantId: '',      // ID кассы Payme
  clickServiceId: '', clickMerchantId: '',
  voice: 'elevenlabs',      // 'gemini' — после настройки функции gemini-live-token и ключа Google
  elevenlabsAgentId: 'agent_5501m8xxbe1deyt96g2x5wkk31q5'
};
