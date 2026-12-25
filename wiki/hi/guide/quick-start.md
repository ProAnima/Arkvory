---
title: त्वरित शुरुआत
---

# त्वरित शुरुआत

यह पेज शून्य से एक चालू Arkvory सर्वर और एक अपलोड की गई फ़ाइल तक का सबसे छोटा रास्ता दिखाता है। चरण 1 में इंस्टॉलेशन का कोई एक तरीका चुनें, फिर बाकी चरण क्रम से पूरे करें।

इंस्टॉलर केवल प्रोजेक्ट के [रिलीज़ पेज](https://github.com/ProAnima/Arkvory/releases) से डाउनलोड करें और उनके SHA-256 की तुलना उसी रिलीज़ की `native-win32.json` या `native-linux.json` से करें। इंस्टॉलर और पैकेज प्रकाशक प्रमाणपत्र से हस्ताक्षरित नहीं हैं।

## चरण 1. सर्वर इंस्टॉल करें {#step-1-install-the-server}

### Windows {#windows}

आपको x64 पर Windows 10 का संस्करण 1809 या उसके बाद का, या Windows Server 2019 या उसके बाद का, और व्यवस्थापक अधिकार चाहिए। इंटरनेट कनेक्शन की ज़रूरत नहीं है।

1. `Arkvory-Setup-x64.exe` चलाएँ। Windows SmartScreen अज्ञात प्रकाशक के बारे में चेतावनी दे सकता है।
2. **इंस्टॉल करें** पर क्लिक करें और व्यवस्थापक अनुमति के संकेत की पुष्टि करें। इंस्टॉल करके आप लाइसेंस की शर्तें स्वीकार करते हैं।
3. सेटअप पूरा होने पर **Arkvory शुरू करें** पर क्लिक करें। कंसोल स्वामी फ़ॉर्म पर खुलता है, जिसमें एक बार उपयोग होने वाला सेटअप कोड पहले से भरा होता है।
4. नाम और कम से कम 10 वर्णों का पासवर्ड दर्ज करें, फिर [[ui:welcomeCreate]] चुनें। यही पहला व्यवस्थापक खाता है, इसलिए आप नीचे का चरण 3 छोड़ सकते हैं।

सेटअप प्रोग्राम को `C:\Program Files\Arkvory` में और डेटा को `C:\ProgramData\ProAnima\Arkvory` में इंस्टॉल करता है। यह चार Windows सेवाएँ बनाता है: `Arkvorydatabase`, `Arkvoryapi`, `Arkvoryworker` और `Arkvorybackup`। ये किसी साइन-इन किए हुए उपयोगकर्ता के बिना चलती हैं। [Windows](../install/windows) देखें।

### Linux {#linux}

अपने डिस्ट्रीब्यूशन का पैकेज इस्तेमाल करें। पैकेज मैनेजर PostgreSQL सर्वर भी इंस्टॉल करता है (संस्करण 16 से 19 समर्थित हैं)।

```bash
# Debian, Ubuntu
sudo apt install ./Arkvory-amd64.deb

# Fedora, RHEL-संगत
sudo dnf install ./Arkvory-x86_64.rpm
```

इंस्टॉलेशन रूट `/opt/proanima-arkvory` है। पैकेज systemd सेवाएँ `arkvory-database`, `arkvory-api`, `arkvory-worker` और `arkvory-backup` बनाता है। उन्हें जाँचें:

```bash
systemctl status arkvory-api arkvory-worker arkvory-backup
```

[Linux](../install/linux) देखें।

### Docker Compose {#docker-compose}

आपको Compose के साथ Docker चाहिए। Windows पर Linux कंटेनर वाला Docker Desktop इस्तेमाल करें। स्क्रिप्ट Node.js और रिलीज़ डाउनलोड करती है, इसलिए उसे इंटरनेट एक्सेस चाहिए।

रिलीज़ से `install.sh` या `install.ps1` डाउनलोड करें और चलाने से पहले उसे पढ़ लें।

```bash
sudo bash ./install.sh --mode compose
```

Windows पर PowerShell को उसी उपयोगकर्ता के रूप में चलाएँ जो Docker Desktop चलाता है, व्यवस्थापक अधिकार के बिना:

```powershell
.\install.ps1 -Mode compose
```

इंस्टॉलेशन रूट Linux पर `/opt/proanima-arkvory` और Windows पर `C:\ProgramData\ProAnima\Arkvory` है। स्टैक में API, वर्कर, बैकअप एजेंट और PostgreSQL 18 शामिल हैं। [Docker](../install/docker) देखें।

## चरण 2. कंसोल खोलें {#step-2-open-the-console}

सर्वर पर किसी ब्राउज़र में `http://127.0.0.1:8080/console/` खोलें।

शुरू में सर्वर केवल स्थानीय पते `127.0.0.1` पर कनेक्शन स्वीकार करता है। अपने कंप्यूटर से कंसोल खोलने के लिए पोर्ट को SSH से फ़ॉरवर्ड करें:

```bash
ssh -L 8080:127.0.0.1:8080 admin@arkvory.example
```

फिर अपने कंप्यूटर पर `http://127.0.0.1:8080/console/` खोलें। दूसरी मशीनों को एक्सेस देने के लिए पहले [HTTPS](../install/https) सेट करें।

## चरण 3. स्वामी बनाएँ {#step-3-create-the-owner}

यदि आपने `Arkvory-Setup-x64.exe` के तुरंत बाद स्वामी बना लिया है, तो यह चरण छोड़ दें। अगर नहीं बनाया, तो 24 घंटे के भीतर Start मेनू में **Arkvory** खोलें: फ़ॉर्म में सेटअप कोड अभी भी है।

Windows PowerShell स्क्रिप्ट, Linux या Docker से इंस्टॉलेशन में, या जब वह कोड समाप्त हो चुका हो, पहला खाता एक बार उपयोग होने वाले **सेटअप कोड** से बनाएँ। इसे सर्वर पर व्यवस्थापक के रूप में प्राप्त करें:

```bash
sudo arkvory owner-code --root /opt/proanima-arkvory
```

```powershell
& 'C:\Program Files\Arkvory\arkvory.ps1' owner-code --root C:\ProgramData\ProAnima\Arkvory
```

कमांड कोड और कंसोल का एक पता दिखाती है जिसमें कोड पहले से शामिल है। कोड 24 घंटे तक, केवल एक बार और केवल तब तक काम करता है जब तक इंस्टॉलेशन में कोई खाता नहीं है।

1. दिखाया गया पता खोलें, या कंसोल में [[ui:navStart]] खोलें और [[ui:welcomeOwner]] को विस्तृत करें।
2. यदि [[ui:welcomeSetupCode]] फ़ील्ड खाली है, तो उसमें कोड दर्ज करें।
3. स्वामी का नाम और कम से कम 10 वर्णों का पासवर्ड दर्ज करें, फिर [[ui:welcomeCreate]] चुनें। कंसोल आपको स्वामी के रूप में साइन इन कर देता है।

कमांड इंस्टॉलेशन रूट में `config/bootstrap-token.txt` से **पुनर्प्राप्ति कुंजी** पढ़ती है। इस फ़ाइल को गोपनीय रखें और न हटाएँ: इंस्टॉलेशन और अपडेट के टूल इसका उपयोग करते हैं, और आप इसे ब्राउज़र में कभी दर्ज नहीं करते। [सुरक्षा](../operate/security) देखें।

स्वामी व्यवस्थापक है और रिपॉज़िटरी `releases` में लिख सकता है। दूसरी रिपॉज़िटरी बनाने के लिए [[ui:administration]] खोलें और समूह `arkvory-owners` की पंक्ति में [[ui:accessManage]] चुनें। [[ui:grants]] के अंतर्गत कोई नया नाम, जैसे `builds`, टाइप करें, [[ui:write]] चुनें और फिर [[ui:saveGrant]] चुनें। रिपॉज़िटरी का नाम छोटे लैटिन अक्षरों, अंकों, `-` और `_` से बनता है और अधिकतम 64 वर्णों का होता है।

## चरण 4. अपने टूल के लिए कुंजी बनाएँ {#step-4-create-a-key-for-your-tools}

स्क्रिप्ट और कमांड-लाइन क्लाइंट को कुंजी चाहिए। पहले परीक्षण के लिए व्यक्तिगत एक्सेस टोकन इस्तेमाल करें:

1. साइडबार में सबसे नीचे अपने नाम वाला मेनू खोलें, [[ui:accountOpen]] चुनें और [[ui:personalAccessTokens]] ढूँढें।
2. [[ui:tokenName]] दर्ज करें, [[ui:tokenScope]] को [[ui:tokenScopeReadWrite]] पर सेट करें और [[ui:generateToken]] चुनें।
3. टोकन कॉपी करें। यह केवल एक बार दिखाया जाता है।
4. उसे ऐसी फ़ाइल में सहेजें जिसे केवल आप पढ़ सकें, उदाहरण के लिए `~/.arkvory/key`।

CI/CD और डिप्लॉयमेंट एजेंट के लिए इसके बजाय अपनी कुंजी वाला सेवा खाता बनाएँ। [खाते और एक्सेस](../use/accounts) देखें।

## चरण 5. curl से अपलोड और डाउनलोड करें {#step-5-upload-and-download-with-curl}

रिपॉज़िटरी में फ़ाइल पथ वेब सर्वर की फ़ाइल की तरह काम करता है। `PUT` पथ का नया संस्करण सहेजता है और `GET` वर्तमान संस्करण लौटाता है।

```bash
export ARKVORY_KEY="$(cat ~/.arkvory/key)"

# अपलोड
curl -T ./Setup.exe -H "Authorization: Bearer $ARKVORY_KEY" \
  http://127.0.0.1:8080/api/v1/repositories/releases/raw/builds/game/1.0/Setup.exe

# डाउनलोड
curl -fL -H "Authorization: Bearer $ARKVORY_KEY" -o Setup-copy.exe \
  http://127.0.0.1:8080/api/v1/repositories/releases/raw/builds/game/1.0/Setup.exe
```

अपलोड ऐसा JSON लौटाता है:

```json
{
  "path": "builds/game/1.0/Setup.exe",
  "revision": 1,
  "created": true,
  "artifact": { "id": "…", "size": "1048576", "sha256": "…" }
}
```

अगर आप वही बाइट दोबारा अपलोड करते हैं, तो उत्तर `200` और `"created": false` के साथ आता है, और कोई नया संस्करण नहीं बनता। नई फ़ाइल को स्टेटस `201` मिलता है।

PowerShell में:

```powershell
$headers = @{ Authorization = "Bearer $env:ARKVORY_KEY" }
$url = 'http://127.0.0.1:8080/api/v1/repositories/releases/raw/builds/game/1.0/Setup.exe'
Invoke-WebRequest -Method Put -InFile .\Setup.exe -Headers $headers -Uri $url
Invoke-WebRequest -Headers $headers -Uri $url -OutFile .\Setup-copy.exe
```

एक `PUT` अनुरोध 30 मिनट के भीतर पूरा होना चाहिए। बहुत बड़ी फ़ाइलों या धीमे नेटवर्क के लिए कमांड-लाइन क्लाइंट इस्तेमाल करें: वह भागों में अपलोड करता है और विफलता के बाद वहीं से जारी रहता है। [रॉ फ़ाइलें](../protocols/raw-files) देखें।

## चरण 6. कमांड-लाइन क्लाइंट इस्तेमाल करें {#step-6-use-the-command-line-client}

`arkvoryctl` को अपने कंप्यूटर पर इंस्टॉल करें: Windows पर `Arkvory-CLI-Setup-x64.exe`, Linux पर `Arkvory-CLI-amd64.deb` या `Arkvory-CLI-x86_64.rpm`। Node.js 24 वाली CI मशीन पर `arkvoryctl.mjs` भी चलता है।

```bash
arkvoryctl profile add local --server http://127.0.0.1:8080 --token-file ~/.arkvory/key
arkvoryctl doctor
arkvoryctl put ./Setup.exe builds/game/1.0/Setup.exe
arkvoryctl get builds/game/1.0/Setup.exe ./Setup-copy.exe
```

प्रोफ़ाइल रिपॉज़िटरी `releases` इस्तेमाल करती है, जब तक आप `--repository` न जोड़ें। अगर कोई ट्रांसफ़र रुक जाए, तो वही कमांड फिर से चलाएँ: वह वहीं से जारी रहता है जहाँ रुका था और अंत में SHA-256 जाँचता है। क्लाइंट सादा HTTP केवल स्थानीय कंप्यूटर के लिए स्वीकार करता है; दूरस्थ सर्वर के लिए HTTPS इस्तेमाल करें। [कमांड-लाइन क्लाइंट](../protocols/cli) देखें।

## अगले कदम {#next-steps}

- [अवधारणाएँ](./concepts): रिपॉज़िटरी, आर्टिफ़ैक्ट, स्टेज और कुंजियाँ।
- [HTTPS](../install/https): सर्वर को दूसरी मशीनों के लिए सुरक्षित रूप से खोलें।
- [बैकअप](../operate/backups): महत्वपूर्ण डेटा रखने से पहले बैकअप स्टोरेज जोड़ें।
- [पैकेज](../use/packages) और [प्रमोशन](../use/promotion): डिप्लॉयमेंट के लिए संस्करणित बिल्ड।
- [वेब कंसोल](./console): सभी अनुभागों का दौरा।
