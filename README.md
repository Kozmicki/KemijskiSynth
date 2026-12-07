# Chem Beat Studio

Desktop aplikacija za sonifikaciju kemijskih elemenata, molekulskih formula i stvarnih IR spektara. Postojeće Python, web i Swift aplikacije sačuvane su odvojeno.

## Pokretanje na macOS-u

Potrebni su Node.js 22.12 ili noviji (preporučuje se aktualni LTS), npm i Python 3 dostupan kao `python3`. Na Windowsu aplikacija traži `python`; putanja se može odabrati u Postavkama. Python analiza koristi standardnu biblioteku.

```bash
cd /Users/gluvicuko/Projekti/Python/KemijskiSynth
npm install
npm run dev
```

Prvi instalacijski postupak preuzima Electron. Na Windowsu i Linuxu koristite vlastitu putanju do projekta.

## Korištenje

U Molekulama upišite formulu, uključujući zagrade, ili u periodnom sustavu odaberite atome. Klik na element dodaje jedan atom i kratko ga reproducira kroz trenutačni lanac efekata. U Biblioteci odaberite ili uvezite spektar. Studio upravlja s tri sloja, njihovim solo/glasnoćom/panoramom, omotnicom, filterom i efektima. Donja traka ima Play, Pauza, Stop, master, mute i izvoz WAV-a. Pauza zaustavlja tonove; Play ih ponovno pokreće od početka.

Projekti su JSON datoteke. Spremaju formulu, identifikator spektra i postavke, ne zvuk niti sadržaj uvezenog spektra. Stariji projekti ostaju podržani. Za prijenos projekta na drugo računalo prvo ponovno uvezite isti vlastiti `.jdx`. WAV je stereo, 44,1 kHz, 16-bit; trajanje istodobnih slojeva podešava se u Postavkama.

Atomski glasovi slijede `261.625565 × 2^((Z−1)/12)` Hz; IR vrhovi slijede `29979245800 × valni_broj / 2^37` Hz. Svaki atom ima zaseban oscilator. Najviše je 128 atomskih, 16 vršnih i 36 pozadinskih glasova. Ako frekvencija aktivnog sloja prelazi Nyquistovu granicu uređaja, reprodukcija prijavljuje pogrešku umjesto mijenjanja frekvencije. Isključite taj sloj ili promijenite sastav.

U Studiju odaberite **Melodija** i pritisnite Play. Čujni IR vrhovi sviraju redom prema valnom broju; ako ih nema ili nisu čujni prema uključenim i Solo slojevima, svaki atom iz formule postaje jedan korak. Izvor melodije odabire se pri pokretanju: za promjenu izvora pritisnite Stop pa Play. Ostali čujni slojevi i dalje zvuče istodobno.

Radi skladnijeg zvuka frekvencije se oktavno preslikavaju i zaokružuju na C-mol ljestvicu (C3–C5). To je glazbena interpretacija, ne fizičko mjerenje. Prikazuje se trenutni ton i pripadni atom ili IR valni broj; IR vrhovi nisu lažno pripisani pojedinim atomima. Atomska melodija označava aktivni element u periodnom sustavu.

Melodija se ponavlja brzinom 0–300 BPM, s dvije note po otkucaju. Na 0 BPM koraci ne sviraju; ostali istodobni slojevi mogu i dalje zvučati. WAV melodije sadrži jedan puni krug, pa mu trajanje ovisi o broju nota i tempu; za izvoz su potrebni BPM veći od 0 i trajanje do 60 sekundi.

Za acid zvuk pritisnite **Acid preset**: odabiru se melodija, pilasti val, rezonantni low-pass i distortion, a samo izvor melodije postavlja se na Solo. Podesite cutoff, rezonanciju, envelope amount, filter decay, accent i slide te dodajte chorus, phaser, delay, reverb ili trance gate. Acid omotnica filtera, accent i slide aktiviraju se po notama u melodijskom načinu; omotnica zahtijeva uključen filter. Efekti utječu i na WAV.

Način **Bass sekvencer** donosi 32 koraka s notom, accentom i slideom po koraku, pulse/saw oscilator, sub-oscilator, bijeli/ružičasti/smeđi šum i LFO za pitch ili cutoff. Portamento omogućuje klizanje između nota, a zasebni VCF ADSR oblikuje cutoff svakog tona. Filter nudi više tipova i nagib do 48 dB/oct; tro-pojasni EQ i distortion, chorus, phaser, delay, reverb i trance gate rade uživo i u WAV izvozu. Dostupni su TB-303-inspired i Mother-32-inspired presetovi. To su softverske interpretacije, ne točne analogne replike; EQ i efekti dodatne su mogućnosti aplikacije, a ne ugrađene funkcije tih instrumenata.

Način **Modularni rack** otvara patchbay s VCO, sub-oscilatorom, šumom, molekulskim izvorom, LFO-om, sekvencerom, mixerom, ADSR envelopeom, VCF-om, VCA-om i izlazom. Svaki modul ima fizički stilizirane potenciometre za relevantne parametre: VCO valni oblik, oktavu, semitone, fine ugađanje, širinu pulsa i razinu; VCF cutoff, rezonanciju, vrstu i nagib; VCA izlaznu razinu; LFO valni oblik, odredište, rate i depth; ADSR attack, decay, sustain i release. Glasnoća i panorama slojeva, EQ, distortion, chorus, phaser, delay, reverb, gate, master i tempo također imaju potenciometre. Dvoklik vraća svaki potenciometar na tvorničku vrijednost. Promjene se primjenjuju uživo, a ugađanje i razine spremaju se u projekt. Povlačite kabele između audio, CV i gate jackova ili odaberite jedan od 18 kabelskih patch preseta. Molekulski modul ima zasebne izlaze za atome, IR vrhove i IR pozadinu te dodatni izlaz njihova zbroja; svaki sloj može se zasebno spojiti i obraditi. Izvor se može postaviti na VCO, molekule ili oba istodobno; molekulski zvuk prolazi kroz isti envelope, filter, VCA i efekte kao modularni synth. Sekvencer nudi 16 gotovih ritamskih obrazaca duljine 8, 16, 24 ili 32 koraka, uz ručno uređivanje nota, pauza, accentova i slideova. Patchiranje, izvor i sekvencer spremaju se u projekt. Prekinut audio put ili Gate veza prijavljuju se prije reprodukcije i izvoza; VCO način rada zahtijeva i Pitch CV. Ovo je modularno softversko usmjeravanje i DSP obrada, ne fizičko modeliranje analognog Eurorack sklopa. Kemijski i IR načini ostaju dostupni odabirom drugog načina sviranja.

U modularnom načinu Mix Engine nalazi se unutar patchbaya: izlazni jack svakog sloja nalazi se na njegovoj kartici, uz glasnoću i panoramu. Izlaz `MOLECULE All layers out` zasebno daje zbroj slojeva. Svaki zasebni izlaz prolazi kroz glasnoću i panoramu svojeg sloja. Za spajanje povucite kabel ili kliknite izlaz pa ulaz.

U modularnom racku jackovi i postojeći potenciometri smješteni su zajedno na VCO, SUB, NOISE, ADSR, LFO, sekvenceru, filteru, VCA-u, EQ-u, efektima i izlazu. Preimenovanje aplikacije ne mijenja format starih projekata ni lokaciju korisničkih podataka.

Prečaci su **Ctrl/Cmd+S** za spremanje, **Ctrl/Cmd+O** za otvaranje, **Ctrl/Cmd+N** za novi projekt i **Ctrl/Cmd+F** za uključivanje/isključivanje cijelog zaslona. Puni zaslon može se uključiti i gumbom u gornjoj traci; u modularnom načinu VCF se oblikuje patchiranjem ADSR CV izlaza.

U modularnom patchbayu LFO i ADSR CV mogu se spojiti na cutoff i rezonanciju filtera, VCA, master, tri EQ pojasa i njihove prijelazne frekvencije, ulazni drive i mix distorzije, rate i mix chorusa i phasera, vrijeme, feedback i mix delaya, prostor i mix reverba te dubinu gatea. ADSR CV može modulirati i LFO rate te vlastite ADSR parametre; LFO se može spojiti na VCO pitch. ADSR parametri uzorkuju prethodnu vrijednost omotnice na početku svakog tona i primjenjuju je na novi ton; prvi ton počinje bez prethodne omotnice. Modulacija ima fiksnu jačinu po odredištu, bez zasebne kontrole po kabelu, a LFO depth utječe na LFO modulaciju. Vrijednosti novih ulaza za efekte i EQ prijelaze ograničene su na sigurne raspone; isključeni efekti ostaju isključeni. Kod sinkroniziranog delaya CV mijenja vrijeme oko sinkronizirane vrijednosti. Drive CV mijenja razinu signala prije distorzije, ne sam parametar njezine krivulje; distorzija mora biti uključena. Tempo, LFO depth, chorus depth i ostali potenciometri koji nisu navedeni još nemaju CV ulaze; LFO se još ne može spojiti na ADSR parametre ili vlastiti rate. Spajanje i odspajanje kabela tijekom reprodukcije zaustavlja zvuk: ponovno pritisnite Play.

React komponente koriste `.js` datoteke s JSX sintaksom koju obrađuje Vite; ne postoje `.jsx` datoteke u izvornom kodu.

## Podaci i ograničenja

Lokalna [biblioteka spektara](spectra/README.md) sadrži 18 stvarnih NIST Chemistry WebBook spektara; njihov izvor i status nalaze se u [manifestu](spectra/manifest.json). Aceton je u `spectra/aceton.jdx`; zasebna korijenska datoteka nije bila prisutna. Podaci o 118 elemenata dolaze iz PubChem podataka paketa `periodic-table-data`; dio naziva prikazan je na engleskom. Reprezentativne izotopske mase nisu standardne atomske težine.

Python podržava nekomprimirane `XYDATA=(X++(Y..Y))` i `PEAK TABLE`, faktore, DELTAX i broj točaka. Mikrometri se pretvaraju u cm⁻¹, transmitancija u 1−T, a postotna transmitancija najprije u udio. Male vrijednosti izvan raspona mjerenja ostaju prikazane uz upozorenje; za audio se jačina ograničava na 0–1. Apsorbancija i podržani apsorpcijski koeficijenti normaliziraju se za audio. Područja bez mjernih točaka u pozadini su tiha, ne predstavljaju izmjerene vrijednosti. Nepoznate Y jedinice prikazuju se bez sonifikacije. Komprimirani SQZ/DIF/DUP nisu podržani i prijavljuju se kao pogreška. Tablica vrhova ne predstavlja puni spektar i zato nema pozadinski sloj.

## Provjera i pakiranje

```bash
npm test
npm run test:desktop
npm run build
npm run dist
```

Desktop test pokreće stvarni Electron i privremeni Vite poslužitelj na portu 5173. `dist` izrađuje paket za trenutačni OS; za ostale platforme potrebni su odgovarajući alati i provjera na ciljnom sustavu. Python nije ugrađen u paket: instalirajte Python 3 ili ga odaberite u Postavkama. Struktura `resources/python-runtime` omogućuje kasnije dodavanje vlastitog Python runtimea. Paket bez Apple Developer certifikata nije potpisan ni notariziran te macOS može blokirati otvaranje.

## Licenca

Izvorni kod licenciran je pod MIT licencom; pogledajte [LICENSE](LICENSE). Uključeni IR spektri su podaci NIST Chemistry WebBooka, a ne dio MIT licence. NIST dopušta distribuciju svojih podataka uz izričitu atribuciju; izvori pojedinačnih spektara navedeni su u [spectra/README.md](spectra/README.md). NIST ne odobrava niti podupire ovaj projekt.
