# Interface glossary (ru / tg / en)

Source of truth for terms in `frontend/src/i18n`. **Tajik wording has not been reviewed by a native speaker.** Clinical terms are `UNVALIDATED` until a dentist signs them off.

## Core terms

| ru | tg | en | Note |
|---|---|---|---|
| приём | қабул | appointment | The scheduled visit itself: status, cancellation, counts |
| записать на приём | сабт ба қабул | book (an appointment) | The action of booking only |
| запись (в карте, журнале) | сабт | entry, record | Never for an appointment |
| медицинская запись | сабти тиббӣ | medical record | |
| расписание | ҷадвал | schedule | |
| лист ожидания | рӯйхати интизорӣ | waitlist | |
| напоминание | ёдраскунӣ | reminder | |
| пациент | бемор | patient | |
| карточка пациента | корти бемор | patient record | |
| врач | духтур | dentist | Not «табиб» |
| стоматолог | стоматолог | dentist (professional sign-off) | Only in UNVALIDATED notes |
| сотрудник | корманд | staff member | |
| владелец | соҳиб | owner | |
| регистратор | регистратор | receptionist | |
| кабинет | ҳуҷра | room | |
| кресло | курсӣ | chair | |
| филиал | филиал | branch | |
| зубная карта | харитаи дандон | tooth chart | |
| зуб | дандон | tooth | |
| поверхность | сатҳ | surface | |
| эмаль | эмал | enamel | |
| дентин | дентин | dentin | US spelling |
| пульпа | пулпа | pulp | |
| коронка (анатомическая) | тоҷ | crown | |
| корень | реша | root | |
| канал | канал | canal | |
| челюсть | ҷоғ | jaw | |
| десна | милк | gum | |
| диагноз | ташхис | diagnosis | |
| осмотр | муоина | examination | |
| план лечения | нақшаи табобат | treatment plan | |
| черновик | пешнавис | draft | |
| утвердить | тасдиқ кардан | approve | |
| согласие | розигӣ | consent | |
| счёт | ҳисоб | invoice | tg «ҳисоб» also means account |
| оплата | пардохт | payment | |
| сторно | баргардонӣ | reversal | |
| аннулировать | бекор кардан | void | |
| долг | қарз | debt, balance due | |
| касса, смена | касса, навбат | cash, shift | |
| склад | анбор | inventory | |
| партия | партия | batch | |
| списать | аз ҳисоб баровардан | write off | |
| пароль | рамз | password | |
| код | код | code | Authenticator, recovery and entry codes |
| онлайн-запись | сабти онлайн | online booking | Menu section and patient-facing page |
| зарплата | маош | payroll | |
| шаблоны документов | намунаҳои ҳуҷҷатҳо | document templates | |
| двухфакторная защита | муҳофизати дуқабата | two-factor protection | Not «дуомила» |
| журнал аудита | журнали аудит | audit log | Not «дафтари аудит» |

## Style rules

- Brand: **Tabassum** in all three languages. Taglines as in `CONCEPT.md`.
- One term for one thing; use the table.
- Buttons start with a verb (ru infinitive, en imperative, tg «… кардан» or a verbal noun). Short standard nouns such as «Отмена», «Поиск» are fine.
- Errors say what happened and what to do next.
- ru: «ёлочки», ё written consistently, short professional clinic language.
- en: plain US English, sentence case, US dental terms (dentin, sterilization, operatory terms as used in US clinics).
- tg: letters ғ ӣ қ ӯ ҳ ҷ, formal «Шумо» (imperatives in -ед), izofat written joined («сабти бемор»), «мӯҳлат» with ӯ.
- Never rename `{{placeholders}}` or keys. Add `_one/_few/_many/_other` only where the caller passes `count` and the noun changes form.
- Texts used by `frontend/e2e` as selectors (Russian) should change together with the tests.

## Tajik strings to check with a native speaker

| Key | Current | Question |
|---|---|---|
| `app.tagline` | Тартиби ноб дар клиника | Marked for check in `CONCEPT.md` |
| `nav.dashboard`, `dashboard.title` | Намои умумӣ | Wording for "Overview" |
| `dashboard.doctorLoad` | Сарбории духтурон | «сарборӣ» or «бори корӣ» |
| `dashboard.billed`, `dashboard.collected` | Ҳисоб дода шуд / Дарёфт шуд | Finance wording |
| `teeth3d.classes.canine` | дандони неш | Or «дандони ашк» |
| `teeth3d.classes.*Incisor`, `teeth3d.surfaceNames.O` | буранда | Or «дандони пеш» |
| `teeth3d.classes.premolar*`, `molar*` | премоляр, моляр | Or «дандони осиё» |
| `teeth3d.stops.enamel`, `layers.enamel` | Эмал | Or «мино», «сир» |
| `teeth3d.canalNames.*` | комӣ, рухсоравӣ, мезиалию… | Anatomical adjectives |
| `teeth3d.dims.life` | Ҳаёт | Mode name |
| `health.kind.Contraindication` | Манъи истифода | Or «зиддинишондод» |
| `cash.*` (shift) | навбат | Also means a patient's turn |
| `invoices.issue`, `invoices.statuses.Issued` | Содир кардан / Содир шуд | |
| `invoices.reverse`, `reversal` | Баргардонидан / Баргардонӣ | Accounting reversal |
| `ops.*` | стерилизатсия, дастгоҳи стоматологӣ | |
| `security.mfa` | Муҳофизати дуқабата | |
| `login2.title` | Санҷиши дуюм | |
| `inventory.writeOff` | Аз ҳисоб баровардан | |
| `nav.booking` | Сабти онлайн | |
| `nav.documents` | Намунаҳои ҳуҷҷатҳо | «намуна» or «қолиб» |
| `profile.focus.*` | Тамоми клиника: даста, маблағ ва танзимот | «даста» for a team |
| `profile.can.finance_write` | Содир кардани ҳисоб ва қабули пардохт | |
| `ops.receive` | Қабул кардан | «қабул» also means an appointment |
