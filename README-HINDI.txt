PDEX Desk – Windows App (Setup.exe) – आसान गाइड
=================================================

ये app क्या करता है
- PDEX Desk को अपनी window में खोलता है (desk.pdex.me से, इसलिए website का हर update app में अपने-आप आता है)।
- Install होते ही .psheet, .pdoc, .pslides फ़ाइलों पर PDEX का logo आ जाता है और double-click से फ़ाइल PDEX Desk में खुलती है।
- Save / Save As / Open के लिए असली Windows dialog, "Save as PDF" सीधे PDF फ़ाइल में।
- नया version आने पर पूछकर update करता है।

Setup.exe कैसे बनेगा (एक बार का काम, आपके computer पर कुछ install नहीं करना)
1. github.com पर free account बनाइए (या पहले वाला इस्तेमाल करें)।
2. ऊपर "+" > New repository। नाम: pdex-desk-windows। "Public" चुनें (ज़रूरी है, वरना users download नहीं कर पाएँगे)। Create repository।
3. "uploading an existing file" पर click करें। इस ZIP को unzip करके उसके अंदर की सारी चीज़ें
   (.github folder, build folder, main.js, preload.js, offline.html, package.json, README-HINDI.txt) drag करके डालें।
   ध्यान दें: .github folder भी ज़रूर upload हो। Windows में ये folder दिखे नहीं तो File Explorer > View > Hidden items चालू करें।
4. "Commit changes" दबाएँ।
5. ऊपर "Actions" tab खोलें। "Build PDEX Desk for Windows" अपने-आप चलने लगेगा (10–15 मिनट)।
   अगर नहीं चला: Actions > Build PDEX Desk for Windows > Run workflow।
6. हरा ✓ आने के बाद repository के दाईं तरफ़ "Releases" में PDEX-Desk-Setup.exe दिखेगा।

Website पर Download बटन चालू करना
- desk.pdex.me की ZIP में फ़ाइल downloads/desk/github.txt खोलें और आख़िर में एक line लिखें:
      आपका-github-नाम/pdex-desk-windows
  (या Claude को अपना GitHub नाम बता दें, वो ये line डालकर ZIP दे देगा।)
- ZIP Cloudflare पर upload करें। अब desk.pdex.me/download.html पर "Download for Windows" सीधे Setup.exe देगा,
  और Write / Sheet में पहली बार save करने पर users को "Install PDEX Desk for Windows" बटन दिखेगा।

नया version निकालना
- package.json में "version" बढ़ाइए (जैसे 1.0.0 → 1.0.1) और GitHub पर upload करें। नया Setup.exe अपने-आप बनेगा,
  और installed apps users से पूछकर update हो जाएँगे।
- सिर्फ़ website (desk.pdex.me) बदलनी हो तो app बनाने की ज़रूरत नहीं – app हमेशा website से ही चलता है।

ज़रूरी बातें
- Setup.exe पर अभी digital signature (code signing certificate) नहीं है, इसलिए पहली बार Windows
  "Windows protected your PC" दिखा सकता है: More info > Run anyway। ये सिर्फ़ install के समय एक बार आता है।
- Install सिर्फ़ उसी Windows user के लिए होता है, admin password नहीं चाहिए।
- फ़ाइलें सिर्फ़ user के अपने computer पर रहती हैं; app सिर्फ़ वहीं लिखता है जहाँ user ने Save As में चुना।

v1.0.7 – PDex Pack (.pdpack)
- .pdpack files par PDex Pack ka logo aata hai aur double-click se PDex Pack (desk.pdex.me/pack) me khulti hain.
- Start Menu > PDex > "PDex Pack" shortcut. Menu (Alt) > File > PDex Pack.
- Naye files: build/ppack.ico (file icon), build/apps/pack.ico (shortcut icon).
