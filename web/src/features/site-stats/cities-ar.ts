/**
 * Arabic names for cities the offline GeoIP file (DB-IP City Lite) gives in English only.
 * Spellings vary between sources («Ya'bad», «Yabad»), so names are compared after cityKey().
 * A name that is not listed is shown in English as it came.
 */
const CITIES: [string, string[]][] = [
  // Palestine: West Bank
  ["جنين", ["Jenin", "Janin"]],
  ["نابلس", ["Nablus", "Nabulus"]],
  ["رام الله", ["Ramallah", "Ram Allah"]],
  ["البيرة", ["Al-Bireh", "Al Bireh", "El Bireh", "Al Birah", "Bireh"]],
  ["طولكرم", ["Tulkarm", "Tulkarem", "Tulkarim"]],
  ["قلقيلية", ["Qalqilya", "Qalqiliya", "Qalqilyah", "Kalkilya"]],
  ["الخليل", ["Hebron", "Al Khalil", "Al-Khalil", "Khalil"]],
  ["بيت لحم", ["Bethlehem", "Bayt Lahm", "Beit Lahm"]],
  ["أريحا", ["Jericho", "Ariha", "Arihah"]],
  ["سلفيت", ["Salfit", "Salfeet"]],
  ["طوباس", ["Tubas", "Tubbas"]],
  ["القدس", ["Jerusalem", "Al Quds", "Al-Quds", "East Jerusalem"]],
  ["يطا", ["Yatta", "Yata"]],
  ["دورا", ["Dura", "Dawra"]],
  ["حلحول", ["Halhul", "Halhoul"]],
  ["بيت ساحور", ["Beit Sahur", "Bayt Sahur", "Beit Sahour"]],
  ["بيت جالا", ["Beit Jala", "Bayt Jala"]],
  ["قباطية", ["Qabatiya", "Qabatiyah", "Qabatiyya"]],
  ["يعبد", ["Ya'bad", "Yabad", "Ya`bad"]],
  ["عرابة", ["Arraba", "Arrabah", "'Arraba", "Arabah"]],
  ["سيلة الظهر", ["Silat ad Dhahr", "Silat adh Dhahr", "Silat ad-Dhahr", "Silat Al Dhahr"]],
  ["عنبتا", ["Anabta", "'Anabta"]],
  ["بيرزيت", ["Birzeit", "Bir Zeit", "Bir Zayt"]],
  ["أبو ديس", ["Abu Dis", "Abu Dees"]],
  ["الرام", ["al-Ram", "Al Ram", "Ar Ram", "Ar-Ram", "Er Ram"]],
  ["عزون", ["Azzun", "'Azzun", "Azzoun"]],
  ["بيتا", ["Beita", "Bayta"]],
  ["حوارة", ["Huwara", "Huwwara", "Hawara"]],
  ["سنجل", ["Sinjil"]],
  ["برقين", ["Burqin"]],
  ["كفر راعي", ["Kafr Ra'i", "Kafr Rai", "Kufr Ra'i"]],
  ["جبع", ["Jaba'", "Jaba", "Jabaa"]],
  ["عجة", ["Ajjah", "'Ajja", "Ajja"]],
  ["ميثلون", ["Meithalun", "Mithlun", "Meithaloun", "Maythalun"]],
  ["الزبابدة", ["Zababdeh", "Az Zababida", "Zababida"]],
  ["طمون", ["Tammun", "Tammoun"]],
  ["عقابا", ["Aqqaba", "'Aqqaba"]],
  ["بيت أمر", ["Beit Ummar", "Bayt Ummar"]],
  ["بني نعيم", ["Bani Na'im", "Bani Naim", "Bani Na`im"]],
  ["الظاهرية", ["Adh Dhahiriya", "Dhahiriya", "Ad Dhahiriya", "Al Dhahiriya"]],
  ["السموع", ["As Samu", "As Samu'", "Samu"]],
  ["العيزرية", ["Al-Eizariya", "Al Eizariya", "Al 'Eizariya", "Eizariya", "Bethany"]],
  ["عناتا", ["Anata", "'Anata"]],
  ["بيتونيا", ["Beitunia", "Baytunya", "Beituniya"]],
  ["سلواد", ["Silwad"]],
  ["ترمسعيا", ["Turmus Ayya", "Turmus'ayya", "Turmusayya"]],
  ["عصيرة الشمالية", ["Asira ash Shamaliya", "'Asira ash Shamaliya"]],
  ["دير الغصون", ["Deir al Ghusun", "Dayr al Ghusun"]],
  ["عتيل", ["Attil", "'Attil"]],
  ["علار", ["Illar", "'Illar"]],
  ["كفر قليل", ["Kafr Qallil"]],
  ["جيوس", ["Jayyus"]],
  ["عصيرة القبلية", ["Asira al Qibliya"]],
  ["اليامون", ["Al Yamun", "Yamun"]],
  ["كفر دان", ["Kafr Dan"]],
  // Palestine: Gaza Strip
  ["غزة", ["Gaza", "Gaza City", "Ghazzah"]],
  ["خان يونس", ["Khan Yunis", "Khan Younis", "Khan Yunus"]],
  ["رفح", ["Rafah"]],
  ["دير البلح", ["Deir al-Balah", "Deir al Balah", "Dayr al Balah"]],
  ["جباليا", ["Jabalia", "Jabalya", "Jabaliya"]],
  ["بيت لاهيا", ["Beit Lahia", "Bayt Lahya", "Beit Lahiya"]],
  ["بيت حانون", ["Beit Hanoun", "Bayt Hanun", "Beit Hanun"]],
  // 1948 areas
  ["الناصرة", ["Nazareth", "Nazerat", "An Nasira"]],
  ["حيفا", ["Haifa", "Hefa"]],
  ["أم الفحم", ["Umm al-Fahm", "Umm al Fahm", "Umm el Fahm"]],
  ["تل أبيب", ["Tel Aviv", "Tel Aviv-Yafo", "Tel Aviv Yafo"]],
  ["يافا", ["Jaffa", "Yafo"]],
  ["عكا", ["Acre", "Akko"]],
  ["اللد", ["Lod", "Lydda"]],
  ["الرملة", ["Ramla", "Ramle"]],
  ["بئر السبع", ["Beersheba", "Be'er Sheva", "Beer Sheva"]],
  ["الطيبة", ["Tayibe", "Taibe", "At Tayyiba"]],
  ["الطيرة", ["Tira", "At Tira"]],
  ["باقة الغربية", ["Baqa al-Gharbiyye", "Baqa al Gharbiyye", "Baqa el Gharbiya"]],
  ["شفاعمرو", ["Shefa-'Amr", "Shefa Amr", "Shfar'am"]],
  ["سخنين", ["Sakhnin"]],
  ["رهط", ["Rahat"]],
  // Jordan
  ["عمّان", ["Amman", "'Amman"]],
  ["إربد", ["Irbid"]],
  ["الزرقاء", ["Zarqa", "Az Zarqa", "Az Zarqa'"]],
  ["السلط", ["As Salt", "Salt"]],
  ["العقبة", ["Aqaba", "Al 'Aqabah", "Al Aqabah"]],
  ["مادبا", ["Madaba"]],
  ["جرش", ["Jerash", "Jarash"]],
  ["الرصيفة", ["Russeifa", "Ar Rusayfah"]],
  // Gulf and Arab world
  ["دبي", ["Dubai"]],
  ["أبوظبي", ["Abu Dhabi"]],
  ["الشارقة", ["Sharjah", "Ash Shariqah"]],
  ["العين", ["Al Ain", "Al 'Ayn"]],
  ["الرياض", ["Riyadh", "Ar Riyad"]],
  ["جدة", ["Jeddah", "Jiddah"]],
  ["مكة", ["Mecca", "Makkah"]],
  ["المدينة المنورة", ["Medina", "Al Madinah"]],
  ["الدمام", ["Dammam", "Ad Dammam"]],
  ["الخبر", ["Khobar", "Al Khobar"]],
  ["الدوحة", ["Doha", "Ad Dawhah"]],
  ["مدينة الكويت", ["Kuwait City", "Kuwait"]],
  ["المنامة", ["Manama"]],
  ["مسقط", ["Muscat"]],
  ["القاهرة", ["Cairo"]],
  ["الإسكندرية", ["Alexandria"]],
  ["بيروت", ["Beirut"]],
  ["دمشق", ["Damascus"]],
  ["بغداد", ["Baghdad"]],
  // Elsewhere
  ["إسطنبول", ["Istanbul"]],
  ["أنقرة", ["Ankara"]],
  ["برلين", ["Berlin"]],
  ["فرانكفورت", ["Frankfurt am Main", "Frankfurt"]],
  ["ميونخ", ["Munich", "Muenchen"]],
  ["لندن", ["London"]],
  ["باريس", ["Paris"]],
  ["أمستردام", ["Amsterdam"]],
  ["ستوكهولم", ["Stockholm"]],
  ["كوبنهاغن", ["Copenhagen"]],
  ["فيينا", ["Vienna"]],
  ["روما", ["Rome"]],
  ["مدريد", ["Madrid"]],
  ["نيويورك", ["New York", "New York City"]],
  ["شيكاغو", ["Chicago"]],
  ["لوس أنجلوس", ["Los Angeles"]],
  ["هيوستن", ["Houston"]],
  ["ديترويت", ["Detroit"]],
  ["ديربورن", ["Dearborn"]],
  ["سان فرانسيسكو", ["San Francisco"]],
  ["سان خوسيه", ["San Jose"]],
  ["سياتل", ["Seattle"]],
  ["أشبرن", ["Ashburn"]],
  ["تورونتو", ["Toronto"]],
  ["مونتريال", ["Montreal"]],
  ["سيدني", ["Sydney"]],
];

/** Comparison key: lower case, no accents, no apostrophes, hyphens as spaces, single spaces. */
export function cityKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['`’‘ʼʿ]/g, "")
    .replace(/[-_.]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const AR = new Map<string, string>();
for (const [ar, names] of CITIES) for (const n of names) AR.set(cityKey(n), ar);

/** Arabic name of a city from the GeoIP file («Jenin» gives «جنين»); the English name itself when not listed. */
export function cityNameAr(name: string): string {
  return AR.get(cityKey(name)) ?? name;
}
