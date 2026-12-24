export function legal(ru){
const data=ru?[
['Условия использования','Sonarate — бесплатный инструмент для оценки музыки. Демоверсия находится на стадии тестирования. Пользуйтесь только материалами, которые вы вправе использовать. Не загружайте чужие тексты и музыку в публичные поля. Внешние сайты работают по собственным правилам.'],
['Сообщество','Опубликованные оценки, изменения по времени, профили, подписки, списки, лайки и комментарии доступны публично. Не публикуйте личные данные, угрозы, спам или чужие произведения. Запрещены накрутки и выдача себя за других. Автор сохраняет права на свои публикации и разрешает показывать их и учитывать в рейтингах до удаления.'],
['Конфиденциальность','Локальная версия хранит файлы, обложки, тексты, черновики и настройки на устройстве. Ими могут воспользоваться другие люди с доступом к тому же профилю браузера. Поиск по названию передаёт запрос и сетевой адрес в MusicBrainz. Внешние ссылки открываются отдельно.'],
['Учётная запись','Сервер хранит логин, хеши пароля и кода восстановления, данные сеанса и публикации. Они нужны для входа, защиты от злоупотреблений и работы сообщества. Временные ограничения используют хеш адреса. Хостинг может обрабатывать сетевые журналы. Экспорт и удаление аккаунта доступны в настройках. Удаление аккаунта убирает ваши публикации. Файлы на устройстве можно удалить через меню трека или очистку данных сайта.'],
['Cookie','Для входа нужен один сессионный cookie на срок до 7 дней. Выйдите, чтобы завершить сеанс. В приложении нет рекламных cookie и сторонней аналитики.'],
['Связь и права','По вопросам данных, жалоб и авторских прав укажите ссылку, предмет обращения, подтверждение полномочий и обратный контакт. '],
['Лицензия','Исходный код распространяется по AGPL-3.0-only. Она не предоставляет права на стороннюю музыку, обложки, тексты и товарные знаки. Иконки Lucide распространяются на условиях ISC и MIT.']
]:[
['Terms of use','Sonarate is a free music rating tool in testing. Use only material you have permission to use. Do not put third-party lyrics or music in public fields. External sites have their own terms.'],
['Community','Published scores, timestamped reactions, profiles, follows, lists, likes and comments are public. No personal data, harassment, spam, impersonation, vote manipulation or infringing content. You retain your rights and allow your contributions to be displayed and aggregated until removed.'],
['Privacy','Files, artwork, lyrics, drafts and preferences stay on your device. They may be accessible to others using the same browser profile. Title searches send your query and network address to MusicBrainz. External links open separately.'],
['Accounts','The server stores usernames, password and recovery hashes, session records and posts for authentication, abuse prevention and community features. Rate limits use hashed network addresses. The host may process connection logs. Export data and delete your account in Settings. Deletion removes your posts. Use track options or clear browser data to delete local files.'],
['Cookies','A session cookie is required for login for up to 7 days. Sign out to end the session. No advertising cookies or third-party analytics.'],
['Contact & copyright','For privacy, abuse and copyright notices, identify the URL, issue, authority to act and a return contact. '],
['License','Source code is licensed under AGPL-3.0-only. This grants no rights to third-party recordings, artwork, lyrics or trademarks. Lucide icons are used under ISC and MIT.']
]
const contact='__OPERATOR_CONTACT__'
if(!contact.startsWith('__'))data[5][1]+=contact
else data[5][1]+=location.protocol==='file:'?(ru?'Локальная версия.':'Local edition.'):(ru?'Используйте форму ниже. Адрес и обращение хранятся для ответа и удаляются при следующем обращении после 90 дней.':'Use the form below. Messages and reply addresses are stored for support and cleared on the next submission after 90 days.')
return data.map(([h,p])=>'<h3>'+h+'</h3><p>'+p+'</p>').join('')+(location.protocol!=='file:'?'<a download href="./source.zip">Source · AGPL-3.0</a>':'<a href="https://www.gnu.org/licenses/agpl-3.0.html" rel="noopener" target="_blank">AGPL-3.0</a>')
}
