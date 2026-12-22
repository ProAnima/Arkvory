---
title: Windows
---

# Windows

Windows पर Arkvory चलाने के तीन तरीके हैं:

- **ग्राफ़िकल इंस्टॉलर** `Arkvory-Setup-x64.exe`। अनुशंसित। यह Windows सेवाएँ और एक समर्पित PostgreSQL डेटाबेस इंस्टॉल करता है। इसे इंटरनेट एक्सेस की ज़रूरत नहीं है।
- **PowerShell स्क्रिप्ट** `install.ps1`। यह वही Windows सेवाएँ इंस्टॉल करती है, लेकिन आपका मौजूदा PostgreSQL सर्वर इस्तेमाल करती है।
- **Docker Desktop**, `install.ps1 -Mode compose` के साथ। केवल मूल्यांकन के लिए। [Docker Compose](./docker) देखें।

## आवश्यकताएँ {#requirements}

- Windows x64, बिल्ड 10.0.17763 या उसके बाद का (Windows 10 संस्करण 1809, Windows Server 2019 या उसके बाद का)।
- Administrators समूह का खाता।
- डेटा के लिए स्थानीय NTFS वॉल्यूम। फ़ाइल स्टोरेज के लिए नेटवर्क शेयर समर्थित नहीं हैं।
- उपयोगकर्ता प्रोफ़ाइल और `AppData` के बाहर की इंस्टॉलेशन डायरेक्टरी। सेवा खाता हर पैरेंट डायरेक्टरी को पढ़ पाने में सक्षम होना चाहिए।

## ग्राफ़िकल इंस्टॉलर से इंस्टॉल करें {#install-with-the-graphical-installer}

**इंस्टॉल करने से पहले जाँचें**

केवल SHA-256 से प्रकाशक की पहचान की पुष्टि नहीं होती। नए संस्करणों में अंतर्निहित Ed25519 रिलीज़ कुंजी से `release-inventory.json` सूची के हस्ताक्षर `release-inventory.json.sig` की जाँच होती है। संस्करण 0.8.0 में पूरी रिलीज़ की हस्ताक्षरित सूची नहीं है।

`RELEASE_DIR` में रिलीज़ की केवल 22 फ़ाइलें रखें। संबंधित कमिट की अलग, विश्वसनीय स्रोत प्रति में `npm ci` और `npm run build` चलाएँ। `X.Y.Z` की जगह `v` के बिना अपेक्षित संस्करण और `COMMIT` की जगह 40 अक्षरों वाली पूरी कमिट आईडी लिखें। जाँच विफल होने पर इंस्टॉलेशन रोक दें।

```text
npm run release:sign -- verify "RELEASE_DIR" X.Y.Z COMMIT
```

1. [GitHub Releases](https://github.com/ProAnima/Arkvory/releases) से `Arkvory-Setup-x64.exe` डाउनलोड करें।
2. फ़ाइल चलाएँ। सेटअप Windows की भाषा में खुलता है। उसके पहले पेज पर आप भाषा और थीम बदल सकते हैं; इसके अलावा वह कुछ नहीं पूछता। इस पेज का लिंक लाइसेंस की शर्तें खोलता है, जिन्हें आप इंस्टॉल करके स्वीकार करते हैं।
3. **इंस्टॉल करें** पर क्लिक करें और User Account Control के संकेत की पुष्टि करें।
4. प्रतीक्षा करें, जब तक सेटअप डेटाबेस और सेवाएँ तैयार करता है। उसका अंतिम चरण स्वामी खाते के लिए एक बार उपयोग होने वाला सेटअप कोड जारी करता है।
5. **Arkvory शुरू करें** पर क्लिक करें। कंसोल स्वामी फ़ॉर्म पर खुलता है, जिसमें सेटअप कोड पहले से भरा होता है। स्वामी का नाम और पासवर्ड दर्ज करें और **[[ui:welcomeCreate]]** चुनें। नाम में 3 से 64 वर्ण होते हैं: लैटिन अक्षर, अंक, बिंदु, डैश या अंडरस्कोर। पासवर्ड में 12 से 128 वर्ण होते हैं।

इंस्टॉलर प्रकाशक प्रमाणपत्र से हस्ताक्षरित नहीं है। Windows प्रकाशक को अज्ञात दिखाता है, और सेटअप शुरू होने से पहले SmartScreen चेतावनी दे सकता है। फ़ाइल चलाने से पहले उसके SHA-256 की तुलना उसी रिलीज़ की `native-win32.json` में दिए मान से करें।

सेटअप कोड केवल वही Windows खाता पढ़ सकता है जिसने सेटअप चलाया। कोड 24 घंटे तक, केवल एक बार और केवल तब तक काम करता है जब तक कोई खाता नहीं है। तब तक Start मेनू में **Arkvory** भी कोड के साथ स्वामी फ़ॉर्म खोलता है। 24 घंटे बाद `owner-code` कमांड से नया कोड जारी करें ([PowerShell से इंस्टॉल करें](#install-with-powershell-and-an-existing-postgresql) देखें)।

सेटअप Start मेनू के दो शॉर्टकट भी बनाता है: **Arkvory** (कंसोल) और **Arkvory API and CLI** (कंसोल का सहायता पेज)।

किसी पिछले रिलीज़ के सेटअप से बना इंस्टॉलेशन उसी जगह अपडेट होता है। वह अपना फ़ोल्डर `C:\Program Files\ProAnima\Arkvory`, अपनी सेवाएँ, डेटा और सेटिंग्स रखता है और उसे नया अनइंस्टॉलर मिलता है।

अगर सेटअप बताए कि Microsoft रनटाइम के लिए रीस्टार्ट चाहिए, तो Windows रीस्टार्ट करें और सेटअप फिर से चलाएँ। Arkvory का मौजूदा डेटा सुरक्षित रहता है।

इंस्टॉलेशन के बाद स्वचालित अपडेट बंद रहते हैं। उन्हें चालू करने के लिए [अपडेट](./updates) देखें।

### साइलेंट इंस्टॉलेशन {#silent-installation}

स्वचालित डिप्लॉयमेंट के लिए स्वामी खाता JSON फ़ाइल में रखें। फ़ाइल को ऐसे सुरक्षित करें कि केवल SYSTEM और Administrators उसे पढ़ सकें।

```json
{ "name": "admin", "password": "<कम से कम 12 वर्ण>" }
```

```powershell
.\Arkvory-Setup-x64.exe --silent --owner-file C:\secure\owner.json
```

इंस्टॉलर खाता बनाने के बाद स्वामी फ़ाइल हटा देता है। पासवर्ड को कभी कमांड आर्गुमेंट के रूप में न दें। `--owner-file` के बिना बाद में `owner-code` कमांड से मिले सेटअप कोड से स्वामी बनाएँ। कॉन्फ़िगरेशन पूरा न होने पर सेटअप शून्य के अलावा किसी कोड के साथ समाप्त होता है; कारण उसके लॉग में होता है। अपडेट चलने के दौरान सेटअप न चलाएँ।

पिछले रिलीज़ के लिए लिखी गई स्क्रिप्ट `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART` रख सकती हैं। स्विच `/OWNERFILE=` अब काम नहीं करता: `--owner-file` का उपयोग करें।

## ग्राफ़िकल इंस्टॉलर क्या बनाता है {#what-the-graphical-installer-creates}

| मद                    | स्थान या मान                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| प्रोग्राम फ़ाइलें          | `C:\Program Files\Arkvory` (पिछले रिलीज़ का अपडेट `C:\Program Files\ProAnima\Arkvory` रखता है)                                                 |
| डेटा, कॉन्फ़िगरेशन और लॉग | `C:\ProgramData\ProAnima\Arkvory` (इंस्टॉलेशन रूट)                                                                                             |
| डेटाबेस                 | रूट के `database\` में PostgreSQL 18.7, `127.0.0.1` पर 45329-45348 के पहले खाली पोर्ट पर, जिसे Windows द्वारा बूट के समय आरक्षित पोर्ट से बाहर रखा गया है |
| कंसोल                  | `http://127.0.0.1:8080/console/`                                                                                                           |
| पुनर्प्राप्ति कुंजी         | रूट में `config\bootstrap-token.txt`                                                                                                          |
| अपडेट टास्क             | Task Scheduler में `ProAnimaArkvoryUpdate`। हर मिनट SYSTEM के रूप में चलता है                                                                     |

### सेवाएँ {#services}

| सेवा का नाम        | प्रदर्शित नाम               | खाता                          | स्टार्टअप प्रकार             |
| ----------------- | ------------------------- | ----------------------------- | ------------------------- |
| `Arkvoryapi`      | ProAnima Arkvory api      | `NT AUTHORITY\LocalService`   | Automatic (Delayed Start) |
| `Arkvoryworker`   | ProAnima Arkvory worker   | `NT AUTHORITY\LocalService`   | Automatic (Delayed Start) |
| `Arkvorybackup`   | ProAnima Arkvory backup   | `NT AUTHORITY\LocalService`   | Automatic (Delayed Start) |
| `Arkvorydatabase` | ProAnima Arkvory database | `NT AUTHORITY\NetworkService` | Automatic                 |

सेवाएँ किसी साइन-इन किए हुए उपयोगकर्ता के बिना चलती हैं। API, वर्कर और बैकअप एजेंट LocalService खाता साझा करते हैं। डेटाबेस NetworkService के तहत चलता है, इसलिए API का खाता डेटाबेस फ़ाइलें नहीं पढ़ सकता।

रूट पर पूरा नियंत्रण केवल SYSTEM और Administrators के पास है। LocalService रूट को पढ़ सकता है और केवल `data\`, `logs\` और अपडेट इनबॉक्स में बदलाव कर सकता है। पुनर्प्राप्ति कुंजी और इंस्टॉलर की बाकी क्रेडेंशियल फ़ाइलें केवल SYSTEM और Administrators पढ़ सकते हैं। प्रोग्राम फ़ोल्डर `runtime\`, `releases\`, `config\` और `modules\` Administrators के स्वामित्व में हैं, और केवल SYSTEM और Administrators उन्हें बदल सकते हैं। अगर इनमें से कोई फ़ोल्डर, या उनके अंदर का कोई फ़ोल्डर, junction या symbolic link है, तो Setup और `install.ps1` त्रुटि के साथ रुक जाते हैं। उसे सामान्य फ़ोल्डर से बदलें और Setup फिर से चलाएँ।

## PowerShell और मौजूदा PostgreSQL से इंस्टॉल करें {#install-with-powershell-and-an-existing-postgresql}

यह तरीका तब इस्तेमाल करें जब आपका संगठन पहले से PostgreSQL चलाता है। यह कोई प्रबंधित डेटाबेस सेवा नहीं बनाता और **Apps** में कोई प्रविष्टि नहीं जोड़ता।

1. अपने डेटाबेस व्यवस्थापक से एक खाली डेटाबेस और उसका स्वामी रोल माँगें। Arkvory अपने माइग्रेशन इसी रोल से चलाता है।
2. रिलीज़ से `install.ps1` डाउनलोड करें और उसे पढ़कर जाँच लें।
3. Windows PowerShell को **व्यवस्थापक के रूप में** खोलें और चलाएँ:

```powershell
.\install.ps1 -AutomaticUpdates
```

स्क्रिप्ट PostgreSQL कनेक्शन URL पूछती है। इनपुट छिपा रहता है। फिर यह `nodejs.org` से Node.js 24.24.0 डाउनलोड करती है, उसका SHA-256 जाँचती है और नवीनतम स्थिर रिलीज़ इंस्टॉल करती है। अगर रूट में Node.js पहले से है, तो स्क्रिप्ट उसका उपयोग तभी करती है जब `node.exe` का SHA-256 अपेक्षित हो और फ़ोल्डर में कुछ और न हो। अन्यथा यह Node.js फिर से डाउनलोड करती है और पुराने फ़ोल्डर को `runtime\unverified-…` में ले जाती है।

प्रॉम्प्ट के बजाय आप सुरक्षित JSON फ़ाइल दे सकते हैं:

```json
{ "ARKVORY_DATABASE_URL": "postgresql://arkvory:<पासवर्ड>@db.example:5432/arkvory" }
```

```powershell
.\install.ps1 -Config C:\secure\arkvory.json
```

अगर PowerShell स्क्रिप्ट रोक दे, तो `powershell -ExecutionPolicy Bypass -File .\install.ps1` चलाएँ। इससे नीति केवल इसी प्रोसेस के लिए बदलती है।

| पैरामीटर                      | अर्थ                                                      |
| ---------------------------- | -------------------------------------------------------- |
| `-Root <path>`               | इंस्टॉलेशन रूट। डिफ़ॉल्ट: `C:\ProgramData\ProAnima\Arkvory`    |
| `-Version <x.y.z>`           | नवीनतम की जगह यह स्थिर संस्करण इंस्टॉल करें                     |
| `-Mode windows` या `compose` | Windows सेवाएँ (डिफ़ॉल्ट) या [Docker Compose](./docker)      |
| `-Engine docker` या `podman` | Compose के लिए कंटेनर इंजन                                   |
| `-Config <file>`             | `ARKVORY_*` सेटिंग्स वाली JSON फ़ाइल, डेटाबेस URL सहित         |
| `-Artifact <directory>`      | GitHub की जगह निकाली गई `Arkvory-Windows.zip` से इंस्टॉल करें |
| `-AutomaticUpdates`          | स्वचालित अपडेट चालू करें                                      |
| `-Pin`                       | इंस्टॉल किए गए संस्करण को पिन करें                             |

`-Root`, `-Config` और `-Artifact` को पूर्ण पथ के रूप में दें, उदाहरण के लिए `-Artifact $PWD.Path`।

स्क्रिप्ट स्वामी खाता नहीं बनाती। व्यवस्थापक PowerShell में `& 'C:\Program Files\Arkvory\arkvory.ps1' owner-code --root C:\ProgramData\ProAnima\Arkvory` चलाएँ। यह एक बार उपयोग होने वाला सेटअप कोड और कंसोल का एक पता दिखाता है जिसमें कोड पहले से शामिल है। सर्वर पर वह पता खोलें, स्वामी का नाम और पासवर्ड दर्ज करें और **[[ui:welcomeCreate]]** चुनें। कोड 24 घंटे तक, केवल एक बार और केवल तब तक काम करता है जब तक कोई खाता नहीं है।

## सेवाएँ प्रबंधित करें {#manage-the-services}

```powershell
Get-Service Arkvoryapi, Arkvoryworker, Arkvorybackup, Arkvorydatabase
Restart-Service Arkvoryapi, Arkvoryworker
sc.exe qfailure Arkvoryapi
```

प्रबंधन कमांड के लिए एलिवेटेड PowerShell चाहिए और हमेशा `--root` विकल्प चाहिए:

```powershell
$root = 'C:\ProgramData\ProAnima\Arkvory'
# ग्राफ़िकल इंस्टॉलर
& 'C:\Program Files\Arkvory\arkvory.ps1' status --root $root
# स्क्रिप्ट से इंस्टॉलेशन
& "$root\runtime\node-v24.24.0-win-x64\node.exe" "$root\manage.mjs" status --root $root
```

सभी कमांड देखने के लिए `arkvory.ps1 help` चलाएँ। कमांड [कॉन्फ़िगरेशन](./configuration) और [अपडेट](./updates) में वर्णित हैं।

## विफलता के बाद पुनर्प्राप्ति {#recovery-after-a-failure}

- जब कोई सेवा प्रोसेस बिना अनुरोध के रुक जाता है, तो Windows उसे 10 सेकंड बाद फिर से शुरू करता है। विफलताओं की गिनती एक घंटे बाद शून्य हो जाती है।
- जिस प्रोसेस का मुख्य थ्रेड 60 सेकंड तक अटका रहे, वह खुद समाप्त हो जाता है और Windows उसे फिर से शुरू करता है। [स्वतः पुनर्प्राप्ति](../operate/self-healing) देखें।
- केवल तैयारी की जाँच (readiness check) विफल होने पर सेवा फिर से शुरू नहीं होती (उदाहरण के लिए, जब सर्वर चल रहे अनुरोध पूरे कर रहा हो)। लेकिन जब डेटाबेस जवाब देना बंद कर देता है, तो API और वर्कर यह पुष्टि नहीं कर पाते कि स्टोरेज उन्हीं के पास है: लगभग 8 सेकंड बाद वे खुद समाप्त हो जाते हैं, और डेटाबेस के लौटने तक Windows उन्हें हर 10 सेकंड पर फिर से शुरू करता रहता है।
- जिस सेवा को आप खुद रोकते हैं, वह तब तक रुकी रहती है जब तक आप उसे शुरू न करें या Windows रीस्टार्ट न हो।

ग्राफ़िकल इंस्टॉलर को दोबारा चलाने से सेवाओं का स्टार्टअप प्रकार और रिकवरी कार्रवाइयाँ फिर से सेट हो जाती हैं।

## लॉग {#logs}

| रूट में स्थान          | सामग्री                                                                              |
| ------------------ | ----------------------------------------------------------------------------------- |
| `logs\`            | API, वर्कर और बैकअप एजेंट का आउटपुट। फ़ाइलें 20 MiB पर रोटेट होती हैं; 5 पुरानी फ़ाइलें रखी जाती हैं |
| `logs\updater.log` | अपडेट टास्क का आउटपुट, उसी रोटेशन के साथ                                                 |
| `database\`        | डेटाबेस सेवा के लॉग (`arkvory-database*.log`)                                           |
| `bootstrap.log`    | ग्राफ़िकल इंस्टॉलर के कॉन्फ़िगरेशन चरण का आउटपुट                                             |

सेटअप अपना लॉग उस उपयोगकर्ता के `%TEMP%\arkvory-setup.log` में लिखता है जिसने उसे चलाया। सेटअप कोड उसमें कभी नहीं लिखा जाता। API और वर्कर हर पंक्ति में एक JSON रिकॉर्ड लिखते हैं। [मॉनिटरिंग](../operate/monitoring) देखें।

## अनइंस्टॉल करें {#uninstall}

**Settings > Apps** (सेटिंग्स > ऐप्स) खोलें, **Arkvory** चुनें और **Uninstall** (अनइंस्टॉल करें) पर क्लिक करें। अनइंस्टॉलर:

1. `ProAnimaArkvoryUpdate` टास्क हटाता है।
2. `Arkvorybackup`, `Arkvoryworker`, `Arkvoryapi` और `Arkvorydatabase` को रोककर हटाता है।
3. Setup द्वारा जोड़ा गया डेटाबेस पोर्ट का बहिष्करण हटाता है।
4. प्रोग्राम फ़ाइलें हटाता है।

यह जान-बूझकर `C:\ProgramData\ProAnima\Arkvory` को **रखता** है: डेटाबेस, सारी फ़ाइलें, कॉन्फ़िगरेशन और पुनर्प्राप्ति कुंजी। यह बैकअप स्टोरेज को कभी नहीं छूता। अगर आप बाद में उसी या नए संस्करण का सेटअप चलाते हैं, तो वह रखे गए डेटा के साथ आगे बढ़ता है। डेटा हटाने के लिए पहले बैकअप बनाएँ और फिर फ़ोल्डर खुद हटाएँ।

बिना विंडो के अनइंस्टॉल करने के लिए एलिवेटेड PowerShell में `& 'C:\Program Files\Arkvory\uninstall.exe' --uninstall --silent` चलाएँ।

स्क्रिप्ट से किए गए इंस्टॉलेशन में अनइंस्टॉलर नहीं होता। उसकी सेवाएँ हटाने के लिए एलिवेटेड PowerShell में यह चलाएँ:

```powershell
$root = 'C:\ProgramData\ProAnima\Arkvory'
Unregister-ScheduledTask -TaskName ProAnimaArkvoryUpdate -Confirm:$false
foreach ($role in 'backup', 'worker', 'api') {
  $exe = "$root\service\arkvory-$role.exe"
  if ((Get-Service "Arkvory$role").Status -ne 'Stopped') { & $exe stopwait }
  & $exe uninstall
}
```

## Docker Desktop {#docker-desktop}

Docker Desktop एक उपयोगकर्ता का एप्लिकेशन है। उसके कंटेनर तभी चलते हैं जब यह उपयोगकर्ता साइन इन करे और Docker Desktop शुरू हो जाए। कंप्यूटर रीस्टार्ट होने के बाद तब तक Arkvory उपलब्ध नहीं रहता। अगर आप Docker Desktop से इंस्टॉल करते हैं, तो **Settings > General > Start Docker Desktop when you sign in** चालू करें। यह सेटिंग बंद होने पर इंस्टॉलर और `status` कमांड चेतावनी देते हैं। जिस सर्वर को साइन-इन के बिना शुरू होना है, उसके लिए इस पेज पर बताई गई नेटिव सेवाएँ इस्तेमाल करें।

## समस्या निवारण {#troubleshooting}

| समस्या                                                                  | क्या करें                                                                                                             |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| सेटअप बताता है कि कॉन्फ़िगरेशन पूरा नहीं हुआ                                   | `bootstrap.log`, सेटअप लॉग और डेटाबेस लॉग पढ़ें। डेटाबेस फ़ोल्डर न हटाएँ                                                      |
| `database\bootstrap-started` मौजूद है, लेकिन `database\initialized` नहीं है | डेटाबेस बनाने का काम बीच में रुक गया। क्लस्टर न हटाएँ और SQL हाथ से दोबारा न चलाएँ। कारण ठीक करें और `finish-install` कमांड चलाएँ |
| `Run installer as Administrator`                                       | PowerShell को **Run as administrator** (व्यवस्थापक के रूप में चलाएँ) से शुरू करें                                              |
| `Use a dedicated directory`                                            | रूट में पहले से फ़ाइलें हैं। खाली डायरेक्टरी इस्तेमाल करें। मौजूदा इंस्टॉलेशन को उसके अपने कमांड से प्रबंधित करें                              |
| `Node.js runtime is incomplete after extraction`                       | अपने एंटीवायरस सॉफ़्टवेयर का क्वारंटीन जाँचें                                                                                |
| `Another installation owns this service`                               | किसी दूसरे रूट के इंस्टॉलेशन की सेवाएँ मौजूद हैं। पहले उन्हें हटाएँ                                                                 |

डेटा हटाए बिना अधूरा इंस्टॉलेशन पूरा करने के लिए:

```powershell
& 'C:\Program Files\Arkvory\arkvory.ps1' finish-install --root C:\ProgramData\ProAnima\Arkvory
```

और संकेत [समस्या निवारण](../operate/troubleshooting) में हैं।
