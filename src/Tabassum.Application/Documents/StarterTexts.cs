using Tabassum.Domain.Documents;

namespace Tabassum.Application.Documents;

public sealed record StarterText(string Key, DocumentKind Kind, string Language, string Title, string Body);

/// <summary>
/// Shipped example forms. UNVALIDATED: they are stored unapproved and say so in their first line until a dentist
/// and a lawyer have checked them. They deliberately cite no laws.
/// </summary>
public static class StarterTexts
{
    public static IReadOnlyList<StarterText> For(string language) => language switch
    {
        "ru" => Ru,
        "tg" => Tg,
        "en" => En,
        _ => [],
    };

    private static readonly IReadOnlyList<StarterText> Ru = Build("ru",
        draft: "ЧЕРНОВИК, не проверен. До использования текст должны проверить стоматолог и юрист; после проверки удалите эту строку.",
        who: """
            Клиника: {{clinic_name}}
            Пациент: {{patient_name}}
            Дата рождения: {{birth_date}}
            Номер карты: {{card_number}}
            Дата: {{today}}
            """,
        health: "Я сообщил(а) врачу о своих заболеваниях, аллергии, принимаемых лекарствах, беременности (если применимо) и о прошлых реакциях на лечение.",
        consentEnd: """
            Мне дали возможность задать вопросы, и я получил(а) на них понятные ответы. Я понимаю, что результат лечения не может быть гарантирован полностью. Я могу отказаться от вмешательства или отозвать согласие до его начала.

            Лечащий врач: {{dentist_name}}

            Дополнительно (заполняется врачом): ______________________________
            """,
        texts:
        [
            ("consent_general", DocumentKind.Consent, "Согласие на стоматологическое лечение", """
                Я согласен(на) на осмотр, обследование и стоматологическое лечение в клинике. Врач объяснил мне цель лечения, его основные этапы, возможные другие варианты и то, что может произойти при отказе от лечения.

                Возможны неприятные ощущения, боль, отёк, кровоточивость, реакция на материалы или лекарства и необходимость изменить план лечения. О таких изменениях мне сообщат.
                """),
            ("personal_data", DocumentKind.Consent, "Согласие на обработку персональных данных", """
                Я согласен(на), чтобы клиника собирала, хранила и использовала мои данные: фамилию, имя, отчество, дату рождения, телефон, адрес, а также сведения о здоровье и лечении.

                Телефон: {{phone}}
                Адрес: {{address}}

                Цели: запись на приём, оказание помощи, ведение медицинской документации, расчёты и связь со мной по вопросам лечения. Доступ к данным получают только сотрудники, которым это нужно для работы. Передача третьим лицам возможна с моего согласия или в случаях, когда клиника обязана это сделать.

                Срок хранения: ______________

                Я могу узнать, какие мои данные хранятся, попросить исправить ошибки и отозвать согласие, обратившись в клинику. Отзыв не отменяет действий, выполненных до него, и записей, которые клиника обязана хранить.
                """),
            ("consent_anaesthesia", DocumentKind.Consent, "Согласие на местную анестезию", """
                Я согласен(на) на местную анестезию при стоматологическом лечении. Мне объяснили, для чего она нужна и какие есть другие варианты, включая лечение без обезболивания.

                Возможны: временное онемение, боль или синяк в месте укола, учащённое сердцебиение, головокружение, аллергическая реакция, редко — длительное нарушение чувствительности.
                """),
            ("consent_extraction", DocumentKind.Consent, "Согласие на удаление зуба", """
                Я согласен(на) на удаление зуба (номер зуба): ______. Мне объяснили причину удаления, другие варианты и способы восстановить зубной ряд.

                Возможны: боль, отёк, кровотечение, воспаление лунки, повреждение соседних зубов или пломб, оставшийся фрагмент корня, нарушение чувствительности губы или языка, сообщение с верхнечелюстной пазухой при удалении верхних зубов.
                """),
            ("consent_implant", DocumentKind.Consent, "Согласие на установку зубного имплантата", """
                Я согласен(на) на установку зубного имплантата в области зуба: ______. Мне объяснили этапы и сроки лечения, другие варианты (мостовидный или съёмный протез, отказ от восстановления).

                Возможны: боль, отёк, кровотечение, инфекция, нарушение чувствительности, повреждение пазухи или соседних зубов; имплантат может не прижиться и потребовать удаления или повторной установки. Курение, некоторые болезни и плохая гигиена повышают риск. Мне нужно соблюдать назначения и приходить на контрольные осмотры.
                """),
            ("consent_orthodontic", DocumentKind.Consent, "Согласие на ортодонтическое лечение", """
                Я согласен(на) на ортодонтическое лечение. Мне объяснили цель лечения, вид аппарата, примерный срок и другие варианты, включая отказ от лечения.

                Возможны: дискомфорт, натирание слизистой, изменения эмали и дёсен при недостаточной гигиене, укорочение корней, подвижность зубов, увеличение срока лечения, частичное возвращение зубов в прежнее положение без ретейнера.

                Мне нужно соблюдать гигиену, приходить на приёмы и носить ретенционные аппараты по назначению врача.
                """),
            ("contract_paid_services", DocumentKind.Contract, "Договор на платные стоматологические услуги", """
                Клиника (далее — Исполнитель) и пациент (далее — Заказчик) договорились о следующем.

                1. Предмет. Исполнитель оказывает Заказчику стоматологические услуги:
                {{plan_items}}

                2. Стоимость: {{plan_total}} {{currency}}. Если лечение потребует изменить перечень или стоимость услуг, это согласуется с Заказчиком заранее.

                3. Порядок оплаты: ______________________________

                4. Исполнитель объясняет ход лечения, ведёт медицинскую документацию и сохраняет сведения о пациенте в тайне. Заказчик сообщает достоверные сведения о здоровье, соблюдает назначения и оплачивает услуги.

                5. Заказчик вправе отказаться от дальнейшего лечения и оплачивает фактически оказанные услуги.

                6. Гарантийные условия: ______________________________

                7. Разногласия стороны сначала решают переговорами.

                Телефон Заказчика: {{phone}}
                Адрес Заказчика: {{address}}
                """),
            ("act_completed_work", DocumentKind.Act, "Акт выполненных работ", """
                Выполнены следующие услуги:
                {{plan_items}}

                Итого: {{plan_total}} {{currency}}

                Лечащий врач: {{dentist_name}}

                Замечания пациента: ______________________________
                """),
            ("memo_extraction", DocumentKind.Memo, "Памятка после удаления зуба", """
                Держите марлевый тампон столько, сколько сказал врач. Не трогайте лунку языком и предметами.

                В день удаления не полощите рот активно, не принимайте горячую пищу и напитки, не посещайте баню, избегайте тяжёлой физической нагрузки. Не курите и не употребляйте алкоголь в срок, указанный врачом.

                Лекарства принимайте только так, как назначил врач. Чистите остальные зубы как обычно, осторожно около лунки.

                Сразу свяжитесь с клиникой, если кровотечение не останавливается, боль или отёк усиливаются, поднялась температура, появился неприятный запах или онемение долго не проходит. При затруднении дыхания или глотания срочно вызовите скорую помощь.

                Рекомендации врача: ______________________________
                Телефон клиники: ______________
                Врач: {{dentist_name}}
                """),
        ]);

    private static readonly IReadOnlyList<StarterText> Tg = Build("tg",
        draft: "ЛОИҲА, санҷида нашудааст. Пеш аз истифода матнро бояд духтури дандон ва ҳуқуқшинос санҷанд; пас аз санҷиш ин сатрро нест кунед.",
        who: """
            Клиника: {{clinic_name}}
            Бемор: {{patient_name}}
            Санаи таваллуд: {{birth_date}}
            Рақами корт: {{card_number}}
            Сана: {{today}}
            """,
        health: "Ман ба духтур дар бораи бемориҳоям, аллергия, доруҳои истеъмолшаванда, ҳомиладорӣ (агар дахл дошта бошад) ва аксуламалҳои пештара ба табобат хабар додам.",
        consentEnd: """
            Ба ман имкон доданд, ки саволҳо диҳам, ва ба онҳо ҷавоби фаҳмо гирифтам. Ман мефаҳмам, ки натиҷаи табобатро пурра кафолат додан мумкин нест. Ман метавонам то оғози амал аз он даст кашам ё розигиамро бозпас гирам.

            Духтури табобаткунанда: {{dentist_name}}

            Илова (духтур пур мекунад): ______________________________
            """,
        texts:
        [
            ("consent_general", DocumentKind.Consent, "Розигӣ ба табобати дандон", """
                Ман ба муоина, ташхис ва табобати дандон дар клиника розӣ ҳастам. Духтур ба ман мақсади табобат, марҳилаҳои асосии он, роҳҳои дигари имконпазир ва оқибатҳои рад кардани табобатро фаҳмонд.

                Эҳсоси нороҳатӣ, дард, варам, хунравӣ, аксуламал ба мавод ё дору ва зарурати тағйир додани нақшаи табобат имконпазир аст. Дар бораи чунин тағйирот ба ман хабар медиҳанд.
                """),
            ("personal_data", DocumentKind.Consent, "Розигӣ ба коркарди маълумоти шахсӣ", """
                Ман розӣ ҳастам, ки клиника маълумоти маро ҷамъ оварад, нигоҳ дорад ва истифода барад: насаб, ном, номи падар, санаи таваллуд, телефон, суроға, инчунин маълумот дар бораи саломатӣ ва табобат.

                Телефон: {{phone}}
                Суроға: {{address}}

                Мақсадҳо: сабт ба қабул, расонидани ёрӣ, пешбурди ҳуҷҷатҳои тиббӣ, ҳисоббаробаркунӣ ва тамос бо ман оид ба табобат. Ба маълумот танҳо кормандоне дастрасӣ доранд, ки барои кор ба онҳо лозим аст. Додани маълумот ба шахсони сеюм бо розигии ман ё дар ҳолатҳое имконпазир аст, ки клиника ӯҳдадор аст ин корро кунад.

                Муҳлати нигоҳдорӣ: ______________

                Ман метавонам ба клиника муроҷиат карда, фаҳмам, ки кадом маълумоти ман нигоҳ дошта мешавад, ислоҳи хатогиҳоро хоҳиш кунам ва розигиро бозпас гирам. Бозпасгирӣ амалҳои то он вақт иҷрошуда ва сабтҳоеро, ки клиника бояд нигоҳ дорад, бекор намекунад.
                """),
            ("consent_anaesthesia", DocumentKind.Consent, "Розигӣ ба бедардкунии маҳаллӣ", """
                Ман ба бедардкунии маҳаллӣ ҳангоми табобати дандон розӣ ҳастам. Ба ман фаҳмонданд, ки он барои чӣ лозим аст ва кадом роҳҳои дигар мавҷуданд, аз ҷумла табобат бе бедардкунӣ.

                Имконпазир аст: карахтии муваққатӣ, дард ё кабудӣ дар ҷои сӯзандору, тез задани дил, сарчархзанӣ, аксуламали аллергӣ, кам ҳолатҳо — вайроншавии дарозмуддати ҳискунӣ.
                """),
            ("consent_extraction", DocumentKind.Consent, "Розигӣ ба кандани дандон", """
                Ман ба кандани дандон (рақами дандон): ______ розӣ ҳастам. Ба ман сабаби кандан, роҳҳои дигар ва тарзҳои барқарор кардани қатори дандонҳоро фаҳмонданд.

                Имконпазир аст: дард, варам, хунравӣ, илтиҳоби ҷои дандон, осеб ба дандонҳои ҳамсоя ё пломбаҳо, боқӣ мондани пораи реша, вайроншавии ҳискунии лаб ё забон, пайдо шудани роҳ ба ҷавфи ҷоғи боло ҳангоми кандани дандонҳои боло.
                """),
            ("consent_implant", DocumentKind.Consent, "Розигӣ ба насби импланти дандон", """
                Ман ба насби импланти дандон дар ҷои дандони: ______ розӣ ҳастам. Ба ман марҳилаҳо ва муҳлати табобат, роҳҳои дигар (протези пулмонанд ё кандашаванда, барқарор накардан) фаҳмонда шуданд.

                Имконпазир аст: дард, варам, хунравӣ, сироят, вайроншавии ҳискунӣ, осеб ба ҷавф ё дандонҳои ҳамсоя; имплант метавонад ҷӯш нахӯрад ва гирифтан ё аз нав насб кардани он лозим шавад. Тамокукашӣ, баъзе бемориҳо ва нигоҳубини бади даҳон хавфро зиёд мекунанд. Ман бояд супоришҳоро иҷро кунам ва ба муоинаҳои назоратӣ оям.
                """),
            ("consent_orthodontic", DocumentKind.Consent, "Розигӣ ба табобати ортодонтӣ", """
                Ман ба табобати ортодонтӣ розӣ ҳастам. Ба ман мақсади табобат, намуди асбоб, муҳлати тахминӣ ва роҳҳои дигар, аз ҷумла рад кардани табобат, фаҳмонда шуданд.

                Имконпазир аст: нороҳатӣ, харошидани пардаи луобӣ, тағйирот дар сири дандон ва милк ҳангоми нигоҳубини нокифоя, кӯтоҳшавии решаҳо, ҷунбиши дандонҳо, дароз шудани муҳлати табобат, қисман баргаштани дандонҳо ба ҷои пештара бе ретейнер.

                Ман бояд тозагии даҳонро риоя кунам, ба қабулҳо оям ва асбобҳои нигоҳдорандаро тибқи супориши духтур пӯшам.
                """),
            ("contract_paid_services", DocumentKind.Contract, "Шартномаи хизматрасонии пулакии стоматологӣ", """
                Клиника (минбаъд — Иҷрокунанда) ва бемор (минбаъд — Фармоишгар) дар бораи зерин ба мувофиқа расиданд.

                1. Мавзӯъ. Иҷрокунанда ба Фармоишгар хизматрасониҳои стоматологӣ мерасонад:
                {{plan_items}}

                2. Арзиш: {{plan_total}} {{currency}}. Агар табобат тағйир додани рӯйхат ё арзиши хизматҳоро талаб кунад, ин пешакӣ бо Фармоишгар мувофиқа карда мешавад.

                3. Тартиби пардохт: ______________________________

                4. Иҷрокунанда рафти табобатро мефаҳмонад, ҳуҷҷатҳои тиббиро пеш мебарад ва маълумоти беморро махфӣ нигоҳ медорад. Фармоишгар маълумоти дурустро дар бораи саломатӣ медиҳад, супоришҳоро иҷро мекунад ва хизматро пардохт менамояд.

                5. Фармоишгар ҳақ дорад аз идомаи табобат даст кашад ва хизматҳои воқеан расонидашударо пардохт мекунад.

                6. Шартҳои кафолат: ______________________________

                7. Ихтилофҳоро тарафҳо аввал бо гуфтушунид ҳал мекунанд.

                Телефони Фармоишгар: {{phone}}
                Суроғаи Фармоишгар: {{address}}
                """),
            ("act_completed_work", DocumentKind.Act, "Санади корҳои иҷрошуда", """
                Хизматрасониҳои зерин иҷро шуданд:
                {{plan_items}}

                Ҳамагӣ: {{plan_total}} {{currency}}

                Духтури табобаткунанда: {{dentist_name}}

                Эродҳои бемор: ______________________________
                """),
            ("memo_extraction", DocumentKind.Memo, "Ёддошт пас аз кандани дандон", """
                Докаро ҳамон қадар нигоҳ доред, ки духтур гуфтааст. Ҷои дандонро бо забон ё ашё нарасонед.

                Рӯзи кандан даҳонро сахт нашӯед, хӯрок ва нӯшокии гарм истеъмол накунед, ба ҳаммом наравед, аз кори вазнини ҷисмонӣ худдорӣ кунед. Дар муҳлати муайянкардаи духтур тамоку накашед ва машрубот нанӯшед.

                Доруҳоро танҳо тавре қабул кунед, ки духтур таъин кардааст. Дандонҳои дигарро мисли ҳарвақта тоза кунед, дар наздикии ҷои кандашуда эҳтиёт бошед.

                Агар хунравӣ қатъ нашавад, дард ё варам зиёд шавад, ҳарорат баланд шавад, бӯи нохуш пайдо шавад ё карахтӣ муддати дароз нагузарад, фавран бо клиника тамос гиред. Ҳангоми душвории нафаскашӣ ё фурӯбарӣ ба ёрии таъҷилӣ занг занед.

                Тавсияҳои духтур: ______________________________
                Телефони клиника: ______________
                Духтур: {{dentist_name}}
                """),
        ]);

    private static readonly IReadOnlyList<StarterText> En = Build("en",
        draft: "DRAFT, not validated. A dentist and a lawyer must check this text before use; remove this line after the check.",
        who: """
            Clinic: {{clinic_name}}
            Patient: {{patient_name}}
            Date of birth: {{birth_date}}
            Card number: {{card_number}}
            Date: {{today}}
            """,
        health: "I have told the dentist about my illnesses, allergies, medicines I take, pregnancy (if applicable) and earlier reactions to treatment.",
        consentEnd: """
            I had the opportunity to ask questions and received answers I understand. I understand that the outcome of treatment cannot be fully guaranteed. I may refuse the procedure or withdraw my consent before it starts.

            Treating dentist: {{dentist_name}}

            Additional notes (filled in by the dentist): ______________________________
            """,
        texts:
        [
            ("consent_general", DocumentKind.Consent, "Consent to dental treatment", """
                I agree to examination, diagnostics and dental treatment at the clinic. The dentist has explained the purpose of the treatment, its main stages, the other options and what may happen if I refuse treatment.

                Discomfort, pain, swelling, bleeding, a reaction to materials or medicines and a need to change the treatment plan are possible. I will be told about such changes.
                """),
            ("personal_data", DocumentKind.Consent, "Consent to processing of personal data", """
                I agree that the clinic may collect, store and use my data: full name, date of birth, telephone, address, and information about my health and treatment.

                Telephone: {{phone}}
                Address: {{address}}

                Purposes: booking, providing care, keeping medical records, payments and contacting me about treatment. Only staff who need the data for their work have access to it. It may be passed to third parties with my consent or where the clinic is obliged to do so.

                Storage period: ______________

                I may ask the clinic what data about me is stored, ask to correct mistakes and withdraw this consent. Withdrawal does not undo what was done before it, nor remove records the clinic is obliged to keep.
                """),
            ("consent_anaesthesia", DocumentKind.Consent, "Consent to local anaesthesia", """
                I agree to local anaesthesia during dental treatment. I have been told why it is needed and what the other options are, including treatment without it.

                Possible effects: temporary numbness, pain or bruising at the injection site, a fast heartbeat, dizziness, an allergic reaction and, rarely, a long-lasting change of sensation.
                """),
            ("consent_extraction", DocumentKind.Consent, "Consent to tooth extraction", """
                I agree to the extraction of tooth number: ______. I have been told why it is needed, what the other options are and how the gap can be restored.

                Possible effects: pain, swelling, bleeding, inflammation of the socket, damage to neighbouring teeth or fillings, a root fragment left behind, a change of sensation of the lip or tongue, an opening into the sinus when an upper tooth is removed.
                """),
            ("consent_implant", DocumentKind.Consent, "Consent to a dental implant", """
                I agree to the placement of a dental implant at tooth position: ______. I have been told about the stages and duration of treatment and the other options (a bridge, a removable denture or no replacement).

                Possible effects: pain, swelling, bleeding, infection, a change of sensation, damage to the sinus or neighbouring teeth; the implant may fail to heal in and need to be removed or placed again. Smoking, some illnesses and poor hygiene raise the risk. I need to follow the instructions and attend check-ups.
                """),
            ("consent_orthodontic", DocumentKind.Consent, "Consent to orthodontic treatment", """
                I agree to orthodontic treatment. I have been told the aim of the treatment, the type of appliance, the expected duration and the other options, including no treatment.

                Possible effects: discomfort, sore spots, damage to enamel and gums with poor hygiene, shortening of roots, loose teeth, a longer treatment, teeth moving partly back without a retainer.

                I need to keep my mouth clean, attend appointments and wear retainers as the dentist instructs.
                """),
            ("contract_paid_services", DocumentKind.Contract, "Contract for paid dental services", """
                The clinic (the Provider) and the patient (the Customer) agree as follows.

                1. Subject. The Provider renders the following dental services to the Customer:
                {{plan_items}}

                2. Price: {{plan_total}} {{currency}}. If treatment requires a change of the services or the price, it is agreed with the Customer in advance.

                3. Payment terms: ______________________________

                4. The Provider explains the course of treatment, keeps medical records and keeps patient information confidential. The Customer gives truthful information about health, follows instructions and pays for the services.

                5. The Customer may stop further treatment and pays for the services actually rendered.

                6. Warranty terms: ______________________________

                7. The parties first settle disagreements by negotiation.

                Customer telephone: {{phone}}
                Customer address: {{address}}
                """),
            ("act_completed_work", DocumentKind.Act, "Act of completed work", """
                The following services have been performed:
                {{plan_items}}

                Total: {{plan_total}} {{currency}}

                Treating dentist: {{dentist_name}}

                Patient remarks: ______________________________
                """),
            ("memo_extraction", DocumentKind.Memo, "Aftercare after tooth extraction", """
                Keep the gauze in place for as long as the dentist told you. Do not touch the socket with your tongue or objects.

                On the day of extraction do not rinse vigorously, avoid hot food and drinks, saunas and heavy exercise. Do not smoke or drink alcohol for the time the dentist gave you.

                Take medicines only as the dentist prescribed. Brush your other teeth as usual, gently near the socket.

                Contact the clinic at once if bleeding does not stop, pain or swelling gets worse, you have a fever, a bad smell appears or numbness does not pass. If breathing or swallowing becomes difficult, call emergency services.

                Dentist recommendations: ______________________________
                Clinic telephone: ______________
                Dentist: {{dentist_name}}
                """),
        ]);

    private static List<StarterText> Build(string language, string draft, string who, string health, string consentEnd,
        (string Key, DocumentKind Kind, string Title, string Body)[] texts) =>
        texts.Select(t =>
        {
            // Clinical consents also ask about health and end with the same right-to-ask and right-to-refuse block.
            var clinical = t.Kind == DocumentKind.Consent && t.Key != "personal_data";
            var body = clinical ? $"{t.Body}\n\n{health}\n\n{consentEnd}" : t.Body;
            return new StarterText(t.Key, t.Kind, language, t.Title, $"{draft}\n\n{who}\n\n{body}");
        }).ToList();
}
