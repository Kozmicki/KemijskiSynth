# NIST IR spektri

Spektri su izvorne JCAMP-DX datoteke preuzete iz NIST Chemistry WebBooka. Skripta ih ne generira niti mijenja njihov sadržaj.

NIST dopušta kopiranje i distribuciju svojih podataka uz izričito navođenje NIST-a kao izvora. Pogledajte [NIST licencne uvjete za podatke](https://www.nist.gov/open/copyright-fair-use-and-licensing-statements-srd-data-software-and-technical-series-publications); poveznice na izvorne zapise nalaze se uz pojedine spektre u nastavku. NIST ne odobrava niti podupire ovaj projekt.

## Dostupni spektri

- Aceton (C3H6O, CAS 67-64-1): `aceton.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=acetone&Units=SI)
- Etanol (C2H6O, CAS 64-17-5): `etanol.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=ethanol&Units=SI)
- Dimetil eter (C2H6O, CAS 115-10-6): `dimetil_eter.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=dimethyl+ether&Units=SI)
- Octena kiselina (C2H4O2, CAS 64-19-7): `octena_kiselina.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=acetic+acid&Units=SI)
- Metanol (CH4O, CAS 67-56-1): `metanol.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=methanol&Units=SI)
- Formaldehid (CH2O, CAS 50-00-0): `formaldehid.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=formaldehyde&Units=SI)
- Acetaldehid (C2H4O, CAS 75-07-0): `acetaldehid.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=acetaldehyde&Units=SI)
- Benzen (C6H6, CAS 71-43-2): `benzen.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=benzene&Units=SI)
- Toluen (C7H8, CAS 108-88-3): `toluen.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=toluene&Units=SI)
- Voda (H2O, CAS 7732-18-5): `voda.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=water&Units=SI)
- Amonijak (NH3, CAS 7664-41-7): `amonijak.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=ammonia&Units=SI)
- Metan (CH4, CAS 74-82-8): `metan.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=methane&Units=SI)
- Eten (C2H4, CAS 74-85-1): `eten.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=ethylene&Units=SI)
- Etin (C2H2, CAS 74-86-2): `etin.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=acetylene&Units=SI)
- Ugljikov dioksid (CO2, CAS 124-38-9): `ugljikov_dioksid.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=carbon+dioxide&Units=SI)
- Ugljikov monoksid (CO, CAS 630-08-0): `ugljikov_monoksid.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=carbon+monoxide&Units=SI)
- Sumporov dioksid (SO2, CAS 7446-09-5): `sumporov_dioksid.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=sulfur+dioxide&Units=SI)
- Cikloheksan (C6H12, CAS 110-82-7): `cikloheksan.jdx` — [NIST zapis](https://webbook.nist.gov/cgi/cbook.cgi?Name=cyclohexane&Units=SI)

## Nedostupni spektri

- Dušikov dioksid (NO2, CAS 10102-44-0): NIST record found, but it does not list an IR spectrum.
- Glukoza (C6H12O6, CAS 50-99-7): NIST record found, but it does not list an IR spectrum.

## Pogreške preuzimanja

- Nema.

## Ponovno preuzimanje

Pokrenite `python3 download_spectra.py`. Postojeće valjane datoteke se preskaču, a neispravne se pokušavaju ponovno preuzeti.

## Reprodukcija zvuka

Na macOS-u pokrenite `./run_native_synth.command` iz mape projekta ili dvaput kliknite tu datoteku za izvornu SwiftUI desktop aplikaciju; potreban je Swift compiler i `python3`. Odaberite molekulu i melodijski ili vjerni način, ili kliknite atome u periodnom sustavu. **Sviraj / učitaj** ponovno koristi valjan spremljeni zvuk i metapodatke i nakon zatvaranja aplikacije; ako ih nema, zvuk se generira. Prvo puštanje nakon nadogradnje treba generirati novi zapis: raniji WAV-ovi nemaju potrebne metapodatke ili odvojene atomske slojeve. **Ponovno generiraj** prisilno stvara novi zapis. Predmemorija je u `generated_audio/native_cache`; ranije WAV datoteke ostaju netaknute.

Melodije se ponavljaju, BPM klizač ide od 0 do 300 (0 pauzira melodiju). **STOP** zaustavlja sve zvukove i sprječava automatsko puštanje ako je generiranje u tijeku. Za pojedini atom koristite njegovu tipku u odjeljku „Trenutna reprodukcija”; ponovno puštanje vraća sve odabrane atome. Zvukovi više atoma su odvojeni slojevi s ujednačenom sigurnom razinom; vrlo visoke atomske frekvencije spuštaju se za oktave u čujno područje.

AudioEngine uživo obrađuje sve izvore: low-pass, high-pass, band-pass i notch filter s cutoffom i širinom/rezonancijom, LFO, transpozicija, ADSR cijelog zapisa, distortion, chorus, phaser, delay, reverb i trance gate. Delay se može sinkronizirati s BPM-om (do 2 s), a gate radi u ritmu BPM-a za sve izvore. Phaser je približni efekt s pomičnim notch filtrima; gate se upravlja periodičnim ažuriranjem, a ne zasebnim analognim uređajem. Obrada se čuje tijekom reprodukcije i ne zapisuje u WAV. Dodjele IR vrhova elementima okvirne su, ne pojedinačna mjerenja atoma.
