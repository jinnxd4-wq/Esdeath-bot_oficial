// ============================================================
//  gachaExtra.js — catálogo AMPLIADO para !rw, !waifu y !neko
//
//  Formato por línea:   Nombre|R[|f]
//    R = S (SSR) · A (SR) · B (R)       f = personaje femenino (entra a !waifu)
//  Una línea que empieza con "#" define la serie de las siguientes.
//
//  IDs (estables, NO se reasignan):
//    · general → 1000 + posición en GENERAL
//    · neko    →  300 + posición en NEKO
//  ⚠ Para agregar personajes, escríbelos SIEMPRE AL FINAL de cada bloque
//    (GENERAL / NEKO). Si insertas en medio, los IDs se corren y se rompen
//    los harems guardados.
//  Los nombres deben ser únicos en todo el bot (harem/claim buscan por nombre);
//  si un nombre ya existe, se ignora automáticamente.
// ============================================================

const GENERAL = `
# Solo Leveling
Igris|A
Baek Yoonho|B
Thomas Andre|A
Esil Radiru|B|f
Beru|S

# Jujutsu Kaisen
Nanami Kento|S
Yuta Okkotsu|S
Toji Fushiguro|S
Suguru Geto|S
Mahito|A
Aoi Todo|A
Panda|B
Toge Inumaki|B
Yuki Tsukumo|A|f
Mei Mei|B|f
Choso|A
Kinji Hakari|A
Kenjaku|A
Naobito Zenin|B
Hanami|B
Jogo|A
Rika Orimoto|B|f

# Demon Slayer
Kyojuro Rengoku|S
Giyu Tomioka|S
Tengen Uzui|A
Muichiro Tokito|A
Kanao Tsuyuri|A|f
Doma|A
Akaza|S
Gyomei Himejima|A
Sanemi Shinazugawa|A
Obanai Iguro|B
Kokushibo|S
Genya Shinazugawa|B
Aoi Kanzaki|B|f
Sabito|B
Makomo|B|f

# Attack on Titan
Erwin Smith|S
Hange Zoe|A
Reiner Braun|A
Annie Leonhart|A|f
Jean Kirstein|B
Sasha Blouse|B|f
Zeke Yeager|A
Connie Springer|B
Ymir|B|f
Historia Reiss|A|f
Pieck Finger|B|f
Porco Galliard|B
Falco Grice|B
Gabi Braun|B|f
Kenny Ackerman|A
Grisha Yeager|B

# Naruto
Minato Namikaze|S
Jiraiya|S
Orochimaru|A
Gaara|S
Rock Lee|A
Neji Hyuga|A
Madara Uchiha|S
Obito Uchiha|A
Shikamaru Nara|A
Temari|B|f
Ino Yamanaka|B|f
Tenten|B|f
Kushina Uzumaki|A|f
Konan|A|f
Nagato|A
Kisame Hoshigaki|B
Deidara|A
Sasori|A
Hashirama Senju|S
Tobirama Senju|A
Might Guy|S
Boruto Uzumaki|A
Sarada Uchiha|B|f
Mitsuki|B
Kawaki|B
Itachi Uchiha|S
Kurenai Yuhi|B|f
Mei Terumi|B|f
Anko Mitarashi|B|f
Shizune|B|f
Hiruzen Sarutobi|A
Killer Bee|B
Kabuto Yakushi|B
Zabuza Momochi|A
Haku|A
Asuma Sarutobi|B
Choji Akimichi|B
Kiba Inuzuka|B
Shino Aburame|B
Temari Nara|B|f

# One Piece
Sanji|S
Usopp|A
Tony Tony Chopper|A
Franky|B
Brook|B
Jinbe|A
Trafalgar Law|S
Shanks|S
Edward Newgate|S
Sabo|A
Dracule Mihawk|S
Kaido|S
Charlotte Linlin|A|f
Yamato|A|f
Nefertari Vivi|A|f
Perona|B|f
Eustass Kid|A
Buggy|B
Crocodile|A
Donquixote Doflamingo|S
Rob Lucci|A
Monkey D. Garp|A
Sengoku|B
Kuzan|A
Sakazuki|A
Borsalino|B
Marshall D. Teach|A
Carrot|B|f
Koby|B
Smoker|B
Tashigi|B|f
Reiju Vinsmoke|B|f
Shirahoshi|B|f
Kozuki Oden|A
Kikunojo|B|f
Nami Wano|B|f
Bartolomeo|B
Cavendish|B
Rebecca|B|f
Viola|B|f
Hina|B|f

# Black Clover
Yami Sukehiro|S
Mimosa Vermillion|B|f
Charmy Pappitson|B|f
Mereoleona Vermillion|A|f
Vanessa Enoteca|B|f
Julius Novachrono|S
Luck Voltia|A
Zora Ideale|B
Secre Swallowtail|B|f
Licht|A
Nacht Faust|A
Fuegoleon Vermillion|A
William Vangeance|A
Yuno Grinberryall|B
Gauche Adlai|B
Marie Adlai|B|f
Sol Marron|B|f
Zenon Zogratis|B
Dante Zogratis|A
Lucius Zogratis|A
Langris Vaude|B
Magna Swing|B
Finral Roulacase|B
Gordon Agrippa|B
Grey|B|f
Klaus Lunettes|B
Rill Boismortier|B|f
Noelle Silva|A|f

# Re:Zero
Beatrice|S|f
Roswaal L Mathers|A
Echidna|A|f
Felix Argyle|B
Priscilla Barielle|A|f
Crusch Karsten|A|f
Anastasia Hoshin|B|f
Reinhard van Astrea|S
Satella|A|f
Otto Suwen|B
Julius Juukulius|A
Garfiel Tinsel|B
Elsa Granhiert|B|f
Petra Leyte|B|f
Frederica Baumann|B|f
Meili Portroute|B|f
Wilhelm van Astrea|A
Roswaal Maid Ram|B|f
Puck|B
Theresia van Astrea|B|f
Subaru Natsuki Rem|B|f
Regulus Corneas|B
Lye Batenkaitos|B
Capella Emerada Lugunica|B|f
Ferris|B

# My Hero Academia
Ochaco Uraraka|A|f
Tsuyu Asui|A|f
Momo Yaoyorozu|A|f
Kyoka Jiro|B|f
Eijiro Kirishima|B
Tenya Iida|B
Endeavor|S
Hawks|A
Dabi|A
Tomura Shigaraki|S
Himiko Toga|A|f
Mirko|A|f
Eri|B|f
Mina Ashido|B|f
Mirio Togata|A
Overhaul|B
Fumikage Tokoyami|B
Denki Kaminari|B
Hitoshi Shinso|B
Nejire Hado|B|f
Tamaki Amajiki|B
Aizawa Shota|A
Present Mic|B
Midnight|B|f
Shigaraki's Master All For One|S
Toga's Rival Camie Utsushimi|B|f
Mt. Lady|B|f
Ryukyu|B|f
Itsuka Kendo|B|f
Toru Hagakure|B|f
Mei Hatsume|B|f
Minoru Mineta|B
Mashirao Ojiro|B
Yuga Aoyama|B
Rikido Sato|B
Koji Koda|B
Mezo Shoji|B
Hanta Sero|B
Kosei Tsuburaba|B

# Chainsaw Man
Himeno|A|f
Kobeni Higashiyama|B|f
Angel Devil|A
Pochita|S
Quanxi|A|f
War Devil Yoru|S|f
Nayuta|B|f
Asa Mitaka|A|f
Kishibe|A
Beam|B
Galgali|B
Violence Devil|B
Katana Man|B
Santa Claus|B
Denji's Bat Devil|B
Barem|B
Fami|B|f
Nobana|B
Aging Devil|B
Control Devil|A
Black Devil|B
Chainsaw Devil|S
Gun Devil|S
Falling Devil|B
Aki's Fox Devil|B
Tendo|B

# Dragon Ball
Trunks|S
Goten|B
Krillin|A
Android 18|A|f
Frieza|S
Cell|S
Majin Buu|S
Master Roshi|A
Chi-Chi|B|f
Videl|B|f
Beerus|S
Whis|S
Broly|S
Android 17|B
Tien Shinhan|B
Yamcha|B
Pan|B|f
Kale|B|f
Caulifla|B|f
Jiren|S
Hit|A
Zamasu|A
Goku Black|A
Gotenks|A
Vegito|S
Gogeta|S
Raditz|B
Nappa|B
Ginyu|B
Dende|B
Mr. Satan|B
Launch|B|f
Bulla|B|f
Android 21|A|f
Toppo|B
Cabba|B
Ribrianne|B|f
Supreme Kai Shin|B
Fu|B
Oolong|B
Puar|B
Yajirobe|B
Zeno|S
Grand Priest|A
Vados|A|f
Marcarita|B|f
Mai|B|f
Bardock|A
King Vegeta|B

# Death Note
Ryuk|S
Near|A
Mello|A
Rem|A|f
Soichiro Yagami|B
Kiyomi Takada|B|f
Matsuda|B
Watari|B
Naomi Misora|B|f
Mikami Teru|B
Sayu Yagami|B|f
Ukita|B
Raye Penber|B
Aizawa|B
Mogi|B
Ide|B
Kitamura|B
Gelus|B|f
Sidoh|B

# Bleach
Sosuke Aizen|S
Kenpachi Zaraki|S
Renji Abarai|A
Uryu Ishida|A
Yasutora Sado|B
Rangiku Matsumoto|A|f
Soi Fon|A|f
Kisuke Urahara|S
Genryusai Yamamoto|S
Gin Ichimaru|A
Ulquiorra Cifer|S
Grimmjow Jaegerjaquez|A
Nelliel Tu Odelschwanck|A|f
Retsu Unohana|A|f
Mayuri Kurotsuchi|B
Coyote Starrk|A
Tier Harribel|A|f
Yhwach|S
Orihime Inoue Bleach|B|f
Shunsui Kyoraku|S
Jushiro Ukitake|A
Sajin Komamura|B
Isane Kotetsu|B|f
Hanataro Yamada|B
Momo Hinamori|B|f
Nanao Ise|B|f
Yachiru Kusajishi|B|f
Ikkaku Madarame|B
Yumichika Ayasegawa|B
Rukia Bankai|B|f
Ichigo Hollow|B
Tessai Tsukabishi|B
Yoruichi Human|B|f
Shinji Hirako|A
Love Aikawa|B
Rose Otoribashi|B
Kensei Muguruma|B
Mashiro Kuna|B|f
Hiyori Sarugaki|B|f
Lisa Yadomaru|B|f
Hachigen Ushoda|B
Zangetsu|A
Masaki Kurosaki|B|f
Isshin Kurosaki|A
Karin Kurosaki|B|f
Yuzu Kurosaki|B|f
Ryuken Ishida|B
Jackie Tristan|B|f
Bazz-B|B
Askin Nakk Le Vaar|B
Gerard Valkyrie|B
Haschwalth|B
Lille Barro|B
Bambietta Basterbine|B|f
Candice Catnipp|B|f
Giselle Gewelle|B|f
Meninas McAllon|B|f
Pernida Parnkgjas|B

# Fullmetal Alchemist
Roy Mustang|S
Riza Hawkeye|A|f
Alex Louis Armstrong|A
Scar|A
Lust|A|f
Envy|A
Ling Yao|A
Pride|A
Maes Hughes|A
Izumi Curtis|A|f
Van Hohenheim|A
King Bradley|A
Mei Chang|B|f
Olivier Mira Armstrong|A|f
Gluttony|B
Wrath|B
Greed|A
Sloth|B
Father|S
Winry's Grandmother Pinako|B|f
Maria Ross|B|f
Jean Havoc|B
Heymans Breda|B
Vato Falman|B
Kain Fuery|B
Buccaneer|B
Dr. Marcoh|B
Dr. Knox|B
Kimblee|A
Lan Fan|B|f
Fu|B
Xiao Mei|B
Yoki|B
Dante|B
Hawkeye's Dog Black Hayate|B
Barry the Chopper|B
Basque Grand|B
Fletcher|B
Ed's Teacher Sig Curtis|B
Trisha Elric|B|f
Bido|B
Zampano|B
Jerso|B
Gracia Hughes|B|f
Elicia Hughes|B|f
Yoki's Wife|B|f
Tim Marcoh|B
Lyra|B|f
Rose|B|f
Rose Thomas|B|f
Nina Tucker|B|f
Shou Tucker|B

# Fairy Tail
Wendy Marvell|A|f
Gajeel Redfox|A
Laxus Dreyer|S
Mirajane Strauss|S|f
Juvia Lockser|A|f
Gildarts Clive|S
Makarov Dreyar|A
Levy McGarden|B|f
Cana Alberona|A|f
Jellal Fernandes|S
Zeref Dragneel|S
Lisanna Strauss|B|f
Elfman Strauss|B
Happy|B
Carla|B|f
Panther Lily|B
Millianna|B|f
Meredy|B|f
Ultear Milkovich|A|f
Sting Eucliffe|B
Rogue Cheney|B
Minerva Orland|B|f
Mavis Vermilion|A|f
Irene Belserion|A|f
Ur Milkovich|B|f
Bisca Connell|B|f
Alzack Connell|B
Evergreen|B|f
Freed Justine|B
Bickslow|B
Macao Conbolt|B
Wakaba Mine|B
Romeo Conbolt|B
Warren Rocko|B
Laki Olietta|B|f
Kinana|B|f
Mest Gryder|B
Ichiya Vandalay Kotobuki|B
Sherry Blendy|B|f
Lyon Vastia|A
Hibiki Lates|B
Jenny Realight|B|f
Erik Cobra|B
Angel Midnight|B|f
Brain Zero|B
Hades Purgatory|B
Acnologia|S
Natsu Dragon Force|B
Lucy Heartfilia Star Dress|B|f
Aquarius|B|f
Loke|B
Virgo|B|f
Plue|B
Cancer|B
Taurus|B
Gemini|B

# Sword Art Online
Sinon|A|f
Leafa|A|f
Yui|B|f
Klein|B
Agil|B
Silica|B|f
Lisbeth|B|f
Eugeo|A
Alice Zuberg|S|f
Yuuki Konno|A|f
Heathcliff|A
Sachi|B|f
Strea|B|f
Quinella|B|f
Sugou Nobuyuki|B
Kayaba Akihiko|A
Premiere|B|f
Fanatio Synthesis Two|B|f
Bercouli Synthesis One|B
Kizmel|B|f
Sterben|B
Eldrie Synthesis Thirty-One|B
Medina Orthinanos|B|f
Ronye Arabel|B|f
Tiese Schtrinen|B|f
Cardinal|B|f
Administrator|A|f
Vecta|B

# Tokyo Revengers
Hinata Tachibana|A|f
Chifuyu Matsuno|B
Takashi Mitsuya|B
Keisuke Baji|A
Tetta Kisaki|B
Izana Kurokawa|A
Emma Sano|B|f
Shuji Hanma|B
Kazutora Hanemiya|B
Haruchiyo Sanzu|A
Ran Haitani|B
Rindou Haitani|B
Ryuguji Ken Draken Bonten|B
Hakkai Shiba|B
Taiju Shiba|B
Yuzuha Shiba|B|f
Hajime Kokonoi|B
Takeomi Akashi|B
Senju Kawaragi|B|f
Naoto Tachibana|B
Nahoya Kawata|B
Souya Kawata|B
Smiley Angry|B
Pah-chin|B
Peh-yan|B
Mucho|B
Wakasa Imaushi|B
Benkei Takeda|B
Kakucho|B
Seishu Inui|B
Koko Inui|B
Inupi|B

# Spy x Family
Damian Desmond|B
Franky Franklin|B
Sylvia Sherwood|A|f
Yuri Briar|A
Fiona Frost|A|f
Becky Blackbell|B|f
Bond Forger|A
Henry Henderson|B
Yor Briar|B|f
Camilla|B|f
Millie|B|f
Ewen Egeburg|B
Emile Elman|B
Nightfall|A|f
Daybreak|B
Donovan Desmond|B
Loid Twilight|B
Anya Forger Heart|B|f

# Hunter x Hunter
Chrollo Lucilfer|S
Leorio Paradinight|A
Meruem|S
Isaac Netero|S
Illumi Zoldyck|A
Alluka Zoldyck|A|f
Biscuit Krueger|A|f
Feitan Portor|A
Kite|A
Machi Komacine|B|f
Pakunoda|B|f
Ging Freecss|A
Hisoka Cards|B
Nobunaga Hazama|B
Phinks Magcub|B
Franklin Bordeau|B
Shalnark|B
Uvogin|B
Kortopi|B
Bonolenov|B
Shizuku Murasaki|B|f
Zeno Zoldyck|A
Silva Zoldyck|A
Kalluto Zoldyck|B
Milluki Zoldyck|B
Kikyo Zoldyck|B|f
Canary|B|f
Gotoh|B
Wing|B
Zushi|B
Kurapika Scarlet Eyes|B
Pitou Neferpitou Human|B
Shaiapouf|B
Menthuthuyoupi|B
Komugi|B|f
Bisky Gon|B
Mito Freecss|B|f
Abengane|B
Cheadle Yorkshire|B|f
Pokkle|B
Palm Siberia|B|f
Ikalgo|B
Gon Adult|B
Killua Godspeed|B
Hanzo|B
Tonpa|B
Satotz|B
Menchi|B|f
Buhara|B
Pariston Hill|A
Cheadle|B|f
Beyond Netero|A
Mizaistom Nana|B
Ikalgo Squid|B
Morel Mackernasey|B
Knov|B

# Mob Psycho 100
Ritsu Kageyama|A
Dimple|A
Teruki Hanazawa|A
Tome Kurata|B|f
Toichiro Suzuki|S
Koyama|B
Tsubomi Takane|B|f
Shou Suzuki|A
Mogami Keiji|B
Serizawa Katsuya|A
Ekubo|B
Sakurai Mezato|B
Tsuchiya|B
Hatori|B
Sho Suzuki|B
Musashi Goda|B
Mob Max|B
Mob 100|B

# Vinland Saga
Canute|A
Einar|A
Thorkell|S
Thors|A
Helga|B|f
Ylva|A|f
Snake|B
Bjorn|B
Floki|B
Leif Ericson|B
Sven|B
Ketil|B
Halfdan|B
Gardar|B
Hild|B|f
Garm|B
Arnheid|A|f
Sigurd|B
Olmar|B
Bug-Eyes|B
Pater|B
Willibald|B
Hordaland|B

# Blue Lock
Meguru Bachira|A
Seishiro Nagi|S
Reo Mikage|A
Rensuke Kunigami|B
Jinpachi Ego|A
Shouei Barou|A
Michael Kaiser|S
Alexis Ness|A
Hyoma Chigiri|B
Anri Teieri|B|f
Shido Ryusei|B
Tabito Karasu|B
Zantetsu Tsurugi|B
Gagamaru Dogo|B
Eita Otoya|B
Hiori Yo|B
Raichi Jingo|B
Rin Itoshi Blue|B
Sae Itoshi|S
Kenyu Yukimiya|B
Aryu Jyubei|B
Okuhito Iemon|B
Oliver Aiku|B
Ikki Niko|B
Loki Lorenzo|B
Marc Snuffy|B
Adam Blake|B
Noel Noa|S
Julian Loki|B
Yoichi Isagi Metavision|B

# Kaguya-sama: Love is War
Ai Hayasaka|S|f
Yu Ishigami|A
Miko Iino|A|f
Kei Shirogane|A|f
Tsubame Koyasu|B|f
Maki Shijo|B|f
Hayasaka Sister|B|f
Ino Ino|B
Nagisa Kashiwagi|B|f
Tsubasa Tanaka|B
Erika Tsubasa|B|f
Ishigami Mom|B|f
Shirogane Kei|B|f
Miyuki Shirogane Student Council|B
Kaguya Shinomiya Love Detective|B|f
Chika Fujiwara Singing|B|f
Yu Ishigami Black|B
Miko Iino Rage|B|f
Ai Hayasaka Maid|B|f
Maki Shijo Rival|B|f

# Oshi no Ko
Kana Arima|S|f
Akane Kurokawa|A|f
Mem-Cho|B|f
Miyako Saito|B|f
Taishi Gotanda|B
Frill Shiranui|B|f
Kaburagi|B
Tsukuyomi|B|f
Himekawa Daisuke|B
Yuki Himekawa|B
Gorou Amemiya|A
Sarina Tendoji|A|f
Ai Hoshino Idol|B|f
Aqua Hoshino Dark|B
Ruby Hoshino Dark|B|f
Mashima Heavy|B
Melt Narushima|B
Abiko Samejima|B
Ichigo Saito|B|f
Hikaru Kamiki|A
Kaburagi Taishi|B
Tamaki Fujisaki|B
Taiki Himekawa|B

# Frieren: Beyond Journey's End
Himmel the Hero|S
Heiter|A
Eisen|A
Aura the Guillotine|A|f
Serie|S|f
Lawine|B|f
Kanne|B|f
Sein|B
Ubel|A|f
Land|B
Methode|B
Denken|B
Lernen|B
Edel|B
Wirbel|B
Stille|B
Sense|B
Linie|B|f
Draht|B
Flamme|S|f
Macht|A
Lugner|A
Genau|B
Sorg|B
Gorilla Warrior|B
Fern Young|B|f
Frieren Young|B|f
Stark Young|B
Ehre|B
Qual|B
Vollie|B
Scharf|B
Richter|B
Sonne|B
Pfeil|B
Ende|B
Mimic|B
Granat|A
Kraft|B
Gold|B
Dunkel|B
Kupfer|B

# One Punch Man
Tatsumaki|S|f
Fubuki|A|f
Garou|S
Bang|A
King|A
Mumen Rider|A
Speed-o'-Sound Sonic|A
Boros|S
Metal Bat|B
Child Emperor|B
Amai Mask|A
Atomic Samurai|A
Zombieman|B
Puri-Puri Prisoner|B
Flashy Flash|B
Watchdog Man|B
Blast|S
Silverfang|A
Tank Top Master|B
Sweet Mask|B
Pig God|B
Iaian|B
Drive Knight|B
Stinger|B
Bofoi|B
Genos Demon Cyborg|B
Saitama Serious|B
Elder Centipede|B
Gyoro Gyoro|B
Do-S|B
Vaccine Man|B
Deep Sea King|B
Beast King|B
Ground Dragon|B
Sea King|B
Orochi|A
Psykos|A|f
Evil Natural Water|B
Blizzard|B|f
Lightning Max|B
Bakuzan|B
Suiryu|B
Fubuki Group|B
Blast's Brother|B
Taiyaki|B

# Konosuba
Chomusuke Sama|B
Wiz|A|f
Yunyun|B|f
Eris|A|f
Vanir|B
Luna|B|f
Lalatina Dustiness|B|f
Chris|B|f
Sena|B|f
Axis Aqua|B|f
Aqua Goddess|B|f
Darkness Lalatina|B|f
Kyouya Mitsurugi|B
Dust|B
Kazuma Sato Cunning|B
Yunyun Crimson|B|f
Megumin Explosion|B|f
Hans|B
Sylvia|B|f
Verdia|B|f
Wolbach|B|f
Zesta|B

# Rascal Does Not Dream of Bunny Girl Senpai
Shoko Makinohara|A|f
Sakuta Azusagawa|A
Rio Futaba|A|f
Tomoe Koga|B|f
Kaede Azusagawa|B|f
Nodoka Toyohama|B|f
Yuuma Kunimi|B
Mai Sakurajima Bunny|B|f
Shoko Makinohara Young|B|f
Takumi Fukasawa|B
Miori Mitou|B|f
Ikumi Akagi|B|f
Kento Yamada|B
Rio Futaba Doppelganger|B|f

# The Quintessential Quintuplets
Futaro Uesugi|B
Raiha Uesugi|B|f
Isanari Uesugi|B
Rena Nakano Mom|B|f
Maruo Nakano|B
Nakano Quintuplet Wedding|B|f

# Date A Live
Kotori Itsuka|A|f
Origami Tobiichi|A|f
Yoshino|B|f
Shido Itsuka|B
Kaguya Yamai|B|f
Yuzuru Yamai|B|f
Miku Izayoi|B|f
Natsumi|B|f
Mukuro Hoshimiya|B|f
Reine Murasame|B|f
Mana Takamiya|B|f
Ellen Mira Mathers|A|f
Westcott|A
Nia Honjou|B|f
Rinne Sonogami|B|f
Mio Takamiya|A|f
Tohka Yatogami Princess|B|f
Kurumi Nightmare|B|f
Shiori Murakami|B|f
Mikie|B
Mikado Naoki|B
Ratatoskr Fraxinus|B

# Darling in the Franxx
Ichigo|A|f
Goro|B
Kokoro|B|f
Mitsuru|B
Miku Franxx|B|f
Zorome|B
Futoshi|B
Ikuno|B|f
Nana|B|f
Hachi|B
Papa|B
Dr. Franxx|B
Naomi|B|f
Kirei|B|f
Zero Two Oni|B|f
Hiro Strelizia|B
Strelizia|A|f
Genista|B
Delphinium|B
Chlorophytum|B
Argentea|B
Sakura Franxx|B|f
Mitsuru Franxx|B
Zorome Franxx|B
Nine Alpha|B
Nine Beta|B
Nine Gamma|B
Hachi Franxx|B
Naomi Franxx|B|f
Kirei Franxx|B|f
Ichigo Franxx|B|f
Goro Franxx|B

# Steins;Gate
Mayuri Shiina|A|f
Suzuha Amane|A|f
Itaru Hashida|A
Faris NyanNyan|A|f
Moeka Kiryu|B|f
Ruka Urushibara|B
Kyouma Hououin|B
Tennouji Yuugo|B
Kagari Shiina|B|f
Maho Hiyajo|B|f
Leskinen|B
Alexis Leskinen|B
Daru|B
Okabe Future|B
Kurisu Assistant|B|f
Amadeus Kurisu|B|f
Mayushii|B|f
Rintaro Okabe Mad Scientist|B
Tennoji|B
Yuki Amane|B
Nae Tennouji|B|f
Hiyajo|B|f
Kiryu Moeka|B|f
Urushibara Ruka|B

# Neon Genesis Evangelion
Misato Katsuragi|S|f
Kaworu Nagisa|S
Gendo Ikari|A
Ritsuko Akagi|A|f
Mari Illustrious Makinami|A|f
Toji Suzuhara|B
Kensuke Aida|B
Hikari Horaki|B|f
Yui Ikari|A|f
Kozo Fuyutsuki|B
Ryoji Kaji|A
Pen Pen|B
Maya Ibuki|B|f
Shigeru Aoba|B
Makoto Hyuga|B
Kaji|B
Rei Ayanami Blue|B|f
Asuka Plugsuit|B|f
Shinji Evangelion|B
Unit-01|A
Unit-02|A
Unit-00|B
Unit-03|B
Unit-08|B
Zeruel|B
Ramiel|B
Sachiel|B
Gaghiel|B
Israfel|B
Sandalphon|B
Matarael|B
Sahaquiel|B
Ireul|B
Leliel|B
Bardiel|B
Arael|B
Armisael|B
Tabris|B
Lilith|S|f
Adam|S

# Code Geass
Suzaku Kururugi|S
Kallen Kozuki|S|f
Euphemia li Britannia|A|f
Nunnally Lamperouge|A|f
Schneizel el Britannia|A
Cornelia li Britannia|A|f
Rolo Lamperouge|B
Charles zi Britannia|A
Lloyd Asplund|B
Milly Ashford|B|f
Shirley Fenette|B|f
Jeremiah Gottwald|B
Kaname Ohgi|B
Rakshata Chawla|B|f
Villetta Nu|B|f
Gino Weinberg|B
Anya Alstreim|B|f
Bismarck Waldstein|B
Tamaki Shinichiro|B
Nina Einstein|B|f
Sayoko Shinozaki|B|f
Xingke|B
Tianzi|B|f
Kaguya Sumeragi|B|f
Todoh|B
Diethard Ried|B
Clovis la Britannia|B
Lelouch Zero|B
Zero|A
C.C. Immortal|B|f
V.V.|A
Marianne vi Britannia|A|f
Lloyd|B
Cecile Croomy|B|f
Mao|B
Jeremiah Orange|B
Cornelia Lancelot|B|f
Kallen Guren|B|f
Lancelot|A
Guren|A
Gawain|B
Shinkiro|B

# Akame ga Kill!
Leone|S|f
Chelsea|A|f
Kurome|A|f
Seryu Ubiquitous|A|f
Wave|A
Bulat|A
Najenda|A|f
Sheele|A|f
Lubbock|B
Run|B
Honest|A
Budo|A
Syura|B
Dr. Stylish|B
Zank the Beheader|B
Tsukushi|B|f
Esdeath Ice|B|f
Akame Murasame|B|f
Mine Pumpkin|B|f
Tatsumi Incursio|B
Kurome Yatsufusa|B|f
Cosmina|B|f
Aria|B|f
Sayo|B|f
Ieyasu|B
Susanoo|A
Neuntote|B
Bols|B
Nyau|B
Kyoroclaw|B
Liver|B
Daidara|B
Sheele Extase|B|f
Bulat Incursio|B
Chelsea Gaea Foundation|B|f
Wave Grand Fall|B
Esdeath Mahapadma|B|f

# Tokyo Ghoul
Rize Kamishiro|S|f
Hinami Fueguchi|A|f
Juuzou Suzuya|S
Koutarou Amon|A
Kishou Arima|S
Yoshimura|A
Eto Yoshimura|A|f
Nishiki Nishio|B
Ayato Kirishima|A
Shuu Tsukiyama|A
Hide Nagachika|A
Akira Mado|A|f
Yamori|B
Itori|B|f
Kaya Irimi|B|f
Kuzen Yoshimura|B
Takizawa Seidou|B
Koma Ito|B
Uta|A
Renji Yomo|B
Irimi Kaya|B|f
Kanae von Rosewald|B
Mutsuki Tooru|B
Ginshi Shirazu|B
Hinami Mask|B|f
Touka Airi|B|f
Ken Kaneki White|B
Kaneki Black Reaper|B
Haise Sasaki|S
Kisho Arima Reaper|B
Naki|B
Banjo|B
Hinami's Mother|B|f
Ukina|B|f
Ayato Raven|B
Rize Biting|B|f
Kurona Yasuhisa|B|f
Nashiro Yasuhisa|B
Matsumae|B
Hairu Ihei|B
Mado Akira|B|f
Marude|B
Hanbee Itsukae|B

# Mushoku Tensei
Sylphiette|S|f
Ghislaine Dedoldia|A|f
Orsted|S
Zenith Greyrat|A|f
Paul Greyrat|A
Norn Greyrat|A|f
Cliff Grimoire|B
Elinalise Dragonroad|A|f
Aisha Greyrat|B|f
Lilia Greyrat|B|f
Roxy Young|B|f
Eris Sword|B|f
Rudeus Sage|B
Zanoba Shirone|A
Ruijerd Superdia|S
Nanahoshi Shizuka|A|f
Pursena Adoratoria|B|f
Badigadi|B
Talhand|B
Geese|B
Atofe Rattleya|B|f
Hitogami|A
Sauros|B
Philip Boreas Greyrat|B
Sara Greyrat|B|f
Hilda Boreas Greyrat|B|f
Gisu|B
Jinas Spencer|B
Cliff Grimoire Priest|B
Lucy|B|f
Ruijerd Demon|B
Fitz|B
Kishirika Kishirisu|B|f
Perugius|A
Laplace|A
Nokopara|B
Ghyslaine Stray|B|f

# Bocchi the Rock!
Seika Ijichi|A|f
Kikuri Hiroi|S|f
Futari Gotoh|B|f
Kikuri Drunk|B|f
Hiroi Kikuri Band|B|f
PA-san|B|f
Michiko Gotoh|B|f
Hitori Gotoh Dissolve|B|f
Nijika Ijichi Drums|B|f
Ryo Yamada Bass|B|f
Ikuyo Kita Guitar|B|f
Sister Gotoh|B|f
Jimi Hendrix|B
Kessoku Band|B|f

# Cyberpunk: Edgerunners
Rebecca|S|f
Maine|A
Kiwi|B|f
Adam Smasher|A
Pilar|B
Faraday|B
Dorio|B
Falco|B
Misty|B|f
Gloria Martinez|B|f
Sandra Dorio|B|f
Lucy Netrunner|B|f
David Edgerunner|B
Rebecca Edgerunners|B|f
Kiwi Netrunner|B|f
Nomad Dorio|B
Smasher|B
Faraday Edgerunners|B
Pilar Edgerunners|B
Maine Edgerunner|B
Dorio Edgerunners|B
Falco Edgerunner|B

# Violet Evergarden
Gilbert Bougainvillea|S
Cattleya Baudelaire|A|f
Claudia Hodgins|A
Iris Cannary|B|f
Benedict Blue|B
Dietfried Bougainvillea|B
Erica Brown|B|f
Luculia Marlborough|B|f
Anne Magnolia|B|f
Ann Magnolia|B|f
Maria Montbatten|B|f
Violet Evergarden Doll|B|f
Violet Young|B|f
Hodgins|B
Charlotte Bougainvillea|B|f
Ulysses|B
Leon|B

# Toradora!
Minori Kushieda|A|f
Ami Kawashima|A|f
Yusaku Kitamura|B
Yasuko Takasu|B|f
Kano Kushieda|B|f
Sumire Kanou|B|f
Ryuji Takasu Eyes|B
Taiga Aisaka Palmtop Tiger|B|f
Ami Kawashima Model|B|f
Minori Kushieda Softball|B|f

# Fate/stay night
Saber Alter|S|f
Illyasviel von Einzbern|S|f
Sakura Matou|S|f
Medea|B|f
Archer EMIYA|S
Cu Chulainn|S
Heracles|S
Medusa|A|f
Jeanne d'Arc|A|f
Astolfo|A
Mash Kyrielight|S|f
Ishtar|A|f
Scathach|S|f
Nero Claudius|S|f
Kiritsugu Emiya|A
Kirei Kotomine|A
Gilles de Rais|B
Sasaki Kojiro|A
Hassan of the Serenity|B|f
Atalanta|A|f
Tamamo no Mae|S|f
Okita Souji|A|f
Ereshkigal|A|f
Jack the Ripper|B|f
Mordred|S|f
Altria Alter|B|f
Lancer Diarmuid|A
Rider Iskandar|S
Waver Velvet|B
Archer Gilgamesh Child|B
Zhuge Liang|A
Merlin|S
Ozymandias|A
Jason|B
Medb|A|f
Fergus|B
Artoria Santa|B|f
Nursery Rhyme|B|f
Bazett Fraga McRemitz|B|f
Luvia Edelfelt|A|f
Rin Tohsaka Alt|B|f
Caren Hortensia|B|f
Zouken Matou|B
Kuzuki Souichirou|B
Shinji Matou|B
Taiga Fujimura|B|f
Ayako Mitsuzuri|B|f
Issei Ryudo|B
Bedivere|B
Gawain|A
Lancelot|A
Tristan|A
Percival|B
Galahad|B
Mordred Clarent|B|f
Altera|B|f
Space Ishtar|B|f
Sherlock Holmes|A
Leonardo da Vinci|A|f
Nikola Tesla|B
Edison|B
Hans Christian Andersen|B
Marie Antoinette|B|f
Mata Hari|B|f
Elizabeth Bathory|B|f
Kiyohime|B|f
Tomoe Gozen|B|f
Minamoto no Raikou|A|f
Ibaraki Douji|B|f
Shuten Douji|A|f
Ushiwakamaru|B
Benkei|B
Miyamoto Musashi|S|f
Mysterious Heroine X|A|f
Jeanne Alter|A|f
Siegfried|A
Brynhildr|B|f
Sigurd|B
Kriemhild|B|f
Cleopatra|B|f
Queen Medb|B|f
Penthesilea|B|f
Achilles|S
Hector|B
Paris|B
Odysseus|B
Ajax|B
Atalante Alter|B|f
Orion|B
Artemis|A|f

# Dandadan
Aira Shiratori|A|f
Turbo Granny|S|f
Seiko Ayase|B|f
Jiji|B
Okarun Transformed|B
Momo Ayase Psychic|B|f
Evil Eye|B|f
Acrobatic Silky|B|f
Serpo|B
Flatwoods Monster|B
Kito|B|f
Rokuro|B
Shiratori Aira|B|f
Vamola|B
Mantis Shrimp|B
Jiji Hayashi|B
Tsuchinoko|B
Dover Demon|B
Kinta no Tama|B

# Dr. Stone
Kohaku|A|f
Chrome|A
Tsukasa Shishio|S
Gen Asagiri|A
Taiju Oki|B
Yuzuriha Ogawa|B|f
Kaseki|B
Ryusui Nanami|A
Kinro|B
Ginro|B
Ukyo Saionji|B
Suika|B|f
Nikki|B|f
Magma|B
Hyoga|B
Stanley Snyder|B
Xeno Houston|A
Francois|B
Lillian Weinberg|B|f
Mantle|B
Moz|B
Nanami Ryusui Ship|B
Ruri Ishigami|B|f
Byakuya Ishigami|B
Kirisame|B
Hoe|B
Senku Ishigami Bright|B
Senku Wants Stone|B
Dr. Xeno|B
Stanley|B
Sai Bu|B
Lillian|B|f
Gen's Mentalism|B
Chrome Tool|B
Kaseki Craft|B
Nikki Princess|B|f

# Haikyuu!!
Kei Tsukishima|A
Kenma Kozume|A
Tetsuro Kuroo|A
Koutarou Bokuto|S
Asahi Azumane|B
Daichi Sawamura|A
Yuu Nishinoya|A
Kiyoko Shimizu|A|f
Hitoka Yachi|B|f
Wakatoshi Ushijima|A
Tooru Oikawa|S
Koushi Sugawara|A
Tadashi Yamaguchi|B
Atsumu Miya|A
Osamu Miya|A
Keiji Akaashi|A
Ryunosuke Tanaka|B
Kentaro Futakuchi|B
Satori Tendo|A
Kyotani Kentaro|B
Yaku Morisuke|B
Lev Haiba|B
Hajime Iwaizumi|A
Rintarou Suna|B
Aran Ojiro|B
Kita Shinsuke|A
Sakusa Kiyoomi|A
Hinata Shoyo Crow|B
Kageyama Setter|B
Tsukishima Block|B
Nishinoya Libero|B
Karasuno Coach Ukai|B
Coach Takeda|B
Coach Nekomata|B
Coach Irihata|B
Coach Washijo|B
Ittetsu Takeda|B
Keishin Ukai|B
Naoi Aone|B
Kageyama Kindaichi|B
Kindaichi Yuutarou|B
Kunimi Akira|B
Hanamaki Takahiro|B
Matsukawa Issei|B
Kyoutani|B
Goshiki Tsutomu|B
Semi Eita|B
Shirabu Kenjiro|B
Yahaba Shigeru|B
Watari Shinji|B

# Hell's Paradise
Gabimaru|S
Yuzuriha|A|f
Sagiri Yamada|A|f
Tamiya Tamiya|B
Nurugai|B|f
Chobei Tamiya|B
Yamada Asaemon Genji|B
Yamada Asaemon Shion|B
Vajira|B
Rien|B|f
Tao Fu|B
Zhu Jiang|B
Mei|B|f
Zhu Hong|B
Tensen|B
Lord Tensen|B
Tenzo|B
Kiji Sezen|B
Rien Mei|B|f
Hyakurin|B
Jikka|B
Tamiya Doshin|B
Senta|B
Shion|B
Toma|B
Gantetsusai|B
Yuzuriha Kunoichi|B|f
Gabimaru the Hollow|B
Gabimaru Husband|B
Yamada Asaemon Sagiri|B|f
Asaemon Shimon|B
Asaemon Mei|B|f

# Mashle: Magic and Muscles
Mash Burnedead|S
Lemon Irvine|A|f
Dot Barrett|A
Finn Ames|A
Lance Crown|A
Abel Walker|B
Margarette Macaron|B|f
Rayne Ames|B
Cell War|B
Ryoh Grantz|B
Orter Madl|B
Innocent Zero|S
Lord Voldemort|A
Doom|B
Wahlberg Baigan|B
Dot Barrett Kid|B
Lemon Irvine Dress|B|f
Finn Ames Ryoh|B
Mash Burnedead Beast|B
Sophina Rayne|B|f
Mash Burnedead Muscle|B
Orter Mádl|B
Marco Hartfield|B
Dot|B
Lance|B
Lemon|B|f
Finn|B
Mash|B

# Kaiju No. 8
Kafka Hibino|S
Mina Ashiro|S|f
Reno Ichikawa|A
Kikoru Shinomiya|A|f
Soshiro Hoshina|A
Isao Shinomiya|B
Haruichi Izumo|B
Gen Narumi|B
Aoi Hoshino|B|f
Nina?|B|f
Akitsu Shirakawa|B
Kaiju No. 9|S
Kaiju No. 10|A
Kaiju No. 6|A
Narumi Gen|B
Yuuji Hamano|B
Kaiju No. 8 Unleashed|B
Haruichi|B
Mina|B|f
Kikoru|B|f
Reno|B
Kafka|B

# Sakamoto Days
Taro Sakamoto|S
Shin Asakura|A
Lu Shaotang|A|f
Aoi Sakamoto|B|f
Heisuke Mashimo|B
Nagumo|A
Osaragi|B
Hana Sakamoto|B|f
Shishiba|B
Slur|B
Kashima|B
Gaku Kajiwara|B
Boiled|B
Lu|B|f
Shin|B
Sakamoto|B
Mashimo|B

# Dungeon Meshi
Laios Touden|S
Marcille Donato|S|f
Chilchuck Tims|A
Senshi|A
Falin Touden|A|f
Izutsumi|B|f
Kabru|B
Namari|B
Mithrun|B
Shuro|B
Thistle|B
Lycion|B
Toshiro|B
Yaad|B
Holm|B
Mickbell|B
Pattadol|B
Kuro|B
Fleki|B
Rin|B|f
Laios Chimera|B
Marcille Dungeon Lord|B|f
Marcille Mage|B|f
Chilchuck Thief|B
Senshi Cook|B

# Made in Abyss
Nanachi|S|f
Reg|S
Riko|S|f
Ozen the Immovable|A
Faputa|S|f
Bondrewd|S
Prushka|B|f
Habolg|B
Marulk|B|f
Vueko|B|f
Irumyuui|A|f
Wazukyan|B
Lyza|A|f
Mitty|B|f
Jiruo|B
Belaf|B
Kiyui|B
Maaa|B
Shiggy|B
Ilbleu|B
Mitty Mithi|B|f
Narehate|B
Ganja|B
Torka|B
Ozen|A
Moogie|B
Ilbleu Doctor|B
Lyza the Annihilator|A|f
Takase|B

# The Promised Neverland
Emma|S|f
Norman|S
Ray|S
Isabella|A|f
Krone|B|f
Sister Krone|B|f
Don|B
Gilda|B|f
Anna|B|f
Conny|B|f
Phil|B
Lucas|B
Thoma|B
Sonju|B
Mujika|B
Yugo|B
Lannion|B
Lewis|B
Barbara|B|f
Sandy|B|f
Sister Isabella|B|f
Mama Isabella|B|f
Grace Field|B
Peter Ratri|B
Leslie|B|f
Vincent|B
Violet|B|f
Nigel|B
Oliver|B
Alicia|B|f
Bunny|B|f
Yuugo|B
Ayshe|B|f
Gillian|B
Julius|B
Lucas Neverland|B
Emma Escape|B|f
Norman Hero|B
Ray Brave|B
Isabella Mother|B|f

# Parasyte
Shinichi Izumi|A
Migi|S
Reiko Tamura|A|f
Satomi Murano|B|f
Kana Kimishima|B|f
Hideo Shimada|B
Uragami|B
Gotou|A
Ryoko Tamiya|B|f
Kuramori|B
Hiroko Tamiya|B|f
Mamoru Tamiya|B
Hideo|B
Ryoko|B|f
Migi Hand|B
Gotou Five|B
Tamura Reiko|B|f
Kana|B|f
Satomi|B|f
Shimada|B
Kuwahara|B
Mitsuo|B

# Cowboy Bebop
Jet Black|S
Edward Wong|A|f
Vicious|S
Julia|A|f
Ein|B
Gren|B
Andy|B
Rocco Bonnaro|B
Annie|B|f
Mad Pierrot|B
Lin Shenpu|B
Elektra Ovilo|B|f
Pierrot Le Fou|B
Spike Spiegel Jazz|B
Faye Valentine Wrecked|B|f
Ed Hacker|B|f
Jet Bonsai|B
Bebop Crew|B
Teddy Bomber|B
Asimov|B
Decker|B

# Samurai Champloo
Mugen|S
Jin|S
Fuu|A|f
Sara|B|f
Manzo|B
Kariya|B
Okuru|B
Shino|B|f
Kasumi|B|f
Hotaru|B|f
Mukuro|B
Shibuya|B
Yatsu|B
Mugen Fighter|B
Jin Ronin|B
Fuu Waitress|B|f
Shinobu|B
Sasuke|B

# Trigun
Vash the Stampede|S
Nicholas D. Wolfwood|S
Meryl Stryfe|A|f
Millie Thompson|A|f
Legato Bluesummers|A
Knives Millions|S
Rem Saverem|B|f
Gung-Ho Guns|B
Zazie the Beast|B
Elendira|B
Monev|B
Chapel|B
Dominique|B|f
Rai-Dei|B
Hoppered|B
Livio|B
Vash the Pacifist|B
Wolfwood Cross|B
Kuroneko|B
Legato|B
Knives|B
Rem|B|f
Vash|B
Meryl|B|f
Millie|B|f
Wolfwood|B

# Hellsing
Alucard|S
Seras Victoria|A|f
Integra Hellsing|A|f
Walter C. Dornez|A
Alexander Anderson|S
Pip Bernadotte|B
Luke Valentine|B
Jan Valentine|B
Zorin Blitz|B|f
Rip van Winkle|B
Tubalcain Alhambra|B
Heinkel Wolfe|B|f
Yumie Takagi|B|f
Maxwell|B
Major|B
Doc|B
Millennium|B
Hellsing Org|B
Alucard Young|B
Seras Draculina|B|f
Integra|B|f
Walter|B
Alucard Cromwell|B
Alucard Vlad|B
Alucard Count|B
Alucard Hellsing|B
Alucard Dracula|B
Alucard Master|B

# Berserk
Guts|S
Griffith|S
Casca|A|f
Puck|B
Farnese|A|f
Serpico|A
Zodd the Immortal|A
Schierke|A|f
Isidro|B
Rickert|B
Judeau|B
Pippin|B
Corkus|B
Gaston|B
Slan|B|f
Nosferatu Zodd|B
Void|B
Ubik|B
Grunbeld|B
Irvine|B
Magnifico|B
Silat|B
Locus|B
Daiba|B
Sonia|B|f
Mule Uriel|B
Roderick|B
Luca|B
Casca Shield|B|f
Guts Berserker|B
Griffith Femto|B
Wyald|B
Rosine|B|f
Flora|B|f
Jill|B|f
Charlotte|B|f
Anna|B|f
Mozgus|B
Albion|B
Nina|B|f
Ganishka|B
Emperor|B
Sword Dragon Slayer|B
Beherit|B
Egg of the King|B
Casca Femto|B|f

# JoJo's Bizarre Adventure
Jotaro Kujo|S
Dio Brando|S
Joseph Joestar|S
Jonathan Joestar|A
Giorno Giovanna|S
Josuke Higashikata|A
Jolyne Cujoh|A|f
Noriaki Kakyoin|A
Jean Pierre Polnareff|A
Bruno Bucciarati|S
Narancia Ghirga|B
Guido Mista|B
Yoshikage Kira|S
Diavolo|A
Lisa Lisa|A|f
Caesar Zeppeli|A
Rohan Kishibe|A
Koichi Hirose|B
Muhammad Avdol|B
Iggy|B
Pannacotta Fugo|B
Trish Una|B|f
Rudol von Stroheim|B
Okuyasu Nijimura|B
Yukako Yamagishi|B|f
Tomoko Higashikata|B|f
Reimi Sugimoto|B|f
Anasui|B
Emporio|B
Foo Fighters|B|f
Weather Report|A
Ermes Costello|B|f
Pucci|A
Funny Valentine|A
Johnny Joestar|A
Gyro Zeppeli|A
Diego Brando|B
Hot Pants|B|f
Santana|B
Kars|S
Wamuu|A
Esidisi|A
Straizo|B
Tarkus|B
Bruford|B
Speedwagon|A
Erina Pendleton|B|f
Zeppeli|B
Mario Zucchero|B
Risotto Nero|A
Prosciutto|B
Pesci|B
Ghiaccio|B
Formaggio|B
Illuso|B
Melone|B
Sorbet|B
Gelato|B
Squalo|B
Tiziano|B
Cioccolata|A
Secco|B
Doppio|B
Polpo|B
Coco Jumbo|B
Kenzo|B
Angelo|B
Alessi|B
Mr. President|B
Cream|B
Hol Horse|B
Mannish Boy|B
Vanilla Ice|B
Anubis|B
N'Doul|B
Oingo|B
Boingo|B
Mohammed|B
Abdul|B
Telence|B
Daniel D'Arby|B
Alessi Tower|B
Rubber Soul|B
Steely Dan|B
Midler|B|f
Nena|B|f
Chaka|B|f
Cameo|B
Kenny G|B
Pet Shop|B

# Gurren Lagann
Simon|S
Kamina|S
Yoko Littner|S|f
Nia Teppelin|A|f
Viral|B
Lordgenome|A
Rossiu|B
Kittan|A
Leeron|B
Gimmy|B
Darry|B
Boota|B
Dayakka|B
Nia Spiral Queen|B|f
Simon the Digger|B
Kamina Bro|B
Yoko Gunner|B|f
Viral Lagann|B
Spiral King|A
Anti-Spiral|S
Thymilph|B
Guame|B
Cytomander|B
Adiane|B
Kinon|B|f
Kiyal|B|f
Kiyoh|B|f
Attenborough|B
Rossiu Adai|B

# Kill la Kill
Ryuko Matoi|S|f
Satsuki Kiryuin|S|f
Mako Mankanshoku|A|f
Nui Harime|A|f
Ragyo Kiryuin|A|f
Senketsu|A
Junketsu|A
Ira Gamagori|B
Nonon Jakuzure|B|f
Uzu Sanageyama|B
Houka Inumuta|B
Aikuro Mikisugi|B
Tsumugu Kinagase|B
Soroi Kiryuin|B
Hoomaru|B
Mataro Mankanshoku|B
Barazo Mankanshoku|B
Sukuyo Mankanshoku|B|f
Guts Mankanshoku|B
Takarada|B
Shiro Iori|B
Mako Dog|B
Ryuko Matoi Shirt|B|f
Satsuki Kiryuin Student|B|f
Ragyo Mother|B|f
Nui Harime Seamstress|B|f
Mako Hooligan|B|f
Tsumugu Aikuro|B
Ira Gamagori Discipline|B
Nonon Jakuzure Band|B|f
Uzu Sanageyama Sports|B
Houka Inumuta Info|B
Rei Hououmaru|B|f
Hōōmaru Rei|B|f
Soichiro Mankanshoku|B
Rei|B|f
Sanageyama|B
Jakuzure|B|f
Inumuta|B
Gamagori|B

# Little Witch Academia
Atsuko Kagari|S|f
Diana Cavendish|A|f
Sucy Manbavaran|A|f
Lotte Jansson|A|f
Amanda O'Neill|B|f
Constanze Braunschbank|B|f
Jasminka Antonenko|B|f
Croix Meridies|A|f
Ursula Callistis|A|f
Chariot du Nord|S|f
Andrew Hanbridge|B
Akko|B|f
Professor Finnelan|B
Professor Badcock|B
Professor Nelson|B
Blue Moonstone|B|f
Wangari|B|f
Hannah England|B|f
Barbara Parker|B|f
Shiny Chariot Wand|B|f
Woodward|B
Appleton|B
Daryl|B|f
Bernadette|B|f
Nightfall|B
Samantha|B|f
Frank|B
Kiana|B|f
Mikey|B

# Puella Magi Madoka Magica
Sayaka Miki|A|f
Mami Tomoe|A|f
Kyoko Sakura|A|f
Kyubey|S
Madoka Goddess|B|f
Homura Akemi Devil|B|f
Nagisa Momoe|B|f
Kyoko Lancer|B|f
Mami Musketeer|B|f
Sayaka Knight|B|f
Walpurgisnacht|B
Oktavia von Seckendorff|B|f
Ultimate Madoka|B|f
Hitomi Shizuki|B|f
Kyosuke Kamijo|B
Kyoko Sakura Spear|B|f
Mami Tomoe Musket|B|f
Charlotte Witch|B|f
Gertrud|B
Elly|B|f
Kirika|B|f
Mitakihara|B

# Monogatari
Hitagi Senjougahara|S|f
Mayoi Hachikuji|S|f
Nadeko Sengoku|A|f
Shinobu Oshino|S|f
Koyomi Araragi|A
Meme Oshino|A
Karen Araragi|B|f
Tsukihi Araragi|B|f
Suruga Kanbaru|A|f
Tsubasa Hanekawa Black|B|f
Yotsugi Ononoki|B|f
Kagenui Yozuru|B|f
Deishu Kaiki|B
Ougi Oshino|A|f
Kanbaru Left Hand|B|f
Black Hanekawa|B|f
Kiss-shot Acerola-orion Heart-under-blade|A|f
Kiss-shot|B|f
Hanekawa|B|f
Senjougahara Hitagi|B|f
Hachikuji Mayoi|B|f
Sengoku Nadeko|B|f
Oshino Shinobu|B|f
Araragi Koyomi|B
Kanbaru Suruga|B|f
Oikura Sodachi|B|f
Gaen Izuko|B|f
Kagenui|B|f
Ononoki|B|f
Kaiki|B
Oshino|B
Hanekawa Tsubasa|B|f
Yotsugi|B|f
Sodachi|B|f
Izuko|B|f
Ougi|B|f
Karen|B|f
Tsukihi|B|f
Mayoi|B|f
Nadeko|B|f
Shinobu|B|f

# K-On!
Yui Hirasawa|S|f
Mio Akiyama|S|f
Ritsu Tainaka|A|f
Tsumugi Kotobuki|A|f
Azusa Nakano|A|f
Ui Hirasawa|B|f
Nodoka Manabe|B|f
Sawako Yamanaka|B|f
Jun Suzuki|B|f
Mugi|B|f
Yui|B|f
Mio|B|f
Ritsu|B|f
Azusa|B|f
Ui|B|f
Nodoka|B|f
Sawako|B|f
Jun|B|f
Ton-chan|B
Kotobuki Tsumugi|B|f
Tainaka Ritsu|B|f
Akiyama Mio|B|f
Nakano Azusa|B|f
Hirasawa Yui|B|f
Hirasawa Ui|B|f
Manabe Nodoka|B|f
Yamanaka Sawako|B|f
Suzuki Jun|B|f

# Lucky Star
Konata Izumi|S|f
Kagami Hiiragi|A|f
Tsukasa Hiiragi|A|f
Miyuki Takara|A|f
Minami Iwasaki|B|f
Hiyori Tamura|B|f
Patricia Martin|B|f
Misao Kusakabe|B|f
Ayano Minegishi|B|f
Yutaka Kobayakawa|B|f
Yui Narumi|B|f
Nanako Kuroi|B|f
Konata|B|f
Kagami|B|f
Tsukasa|B|f
Miyuki|B|f
Minami|B|f
Hiyori|B|f
Patricia|B|f
Misao|B|f
Ayano|B|f
Yutaka|B|f
Yui|B|f
Nanako|B|f
Soujirou Izumi|B
Kanata Izumi|B|f
Kagami Twintails|B|f
Tsukasa Cute|B|f
Miyuki Glasses|B|f

# The Melancholy of Haruhi Suzumiya
Haruhi Suzumiya|S|f
Yuki Nagato|S|f
Mikuru Asahina|A|f
Kyon|A
Itsuki Koizumi|A
Tsuruya|B|f
Ryoko Asakura|A|f
Kuyoh Suoh|B|f
Taniguchi|B
Kunikida|B
Shamisen|B
Haruhi|B|f
Yuki|B|f
Mikuru|B|f
Koizumi|B
Asahina Mikuru|B|f
Nagato Yuki|B|f
Suzumiya Haruhi|B|f
Sasaki|B|f
Fujiwara|B
Tachibana Kyoko|B|f
Asakura Ryoko|B|f
Kimidori Emiri|B|f
Okabe Teacher|B
Arakawa|B
Mori Sonoh|B|f
Sonoh|B|f
Tamaru Keiichi|B
Tamaru Yutaka|B
Kimidori|B|f
Mikuru Future|B|f
Yuki Disappearance|B|f
Haruhi Yellow|B|f
Haruhi Bunny|B|f
Mikuru Maid|B|f
Yuki Glasses|B|f

# Clannad
Nagisa Furukawa|S|f
Tomoya Okazaki|A
Kyou Fujibayashi|A|f
Kotomi Ichinose|A|f
Tomoyo Sakagami|A|f
Fuko Ibuki|B|f
Ushio Okazaki|A|f
Sanae Furukawa|B|f
Akio Furukawa|A
Youhei Sunohara|B
Kouko Ibuki|B|f
Misae Sagara|B|f
Mei Sunohara|B|f
Ryou Fujibayashi|B|f
Yukine Miyazawa|B|f
Kappei Hiiragi|B
Naoyuki Okazaki|B
Atsuko Okazaki|B|f
Daruma|B
Tomoya|B
Nagisa|B|f
Kyou|B|f
Kotomi|B|f
Tomoyo|B|f
Fuko|B|f
Ushio|B|f
Sanae|B|f
Akio|B
Youhei|B
Kouko|B|f
Misae|B|f
Mei|B|f
Ryou|B|f
Yukine|B|f

# Angel Beats!
Kanade Tachibana|S|f
Yuri Nakamura|S|f
Yuzuru Otonashi|A
Hideki Hinata|B
Naoi Ayato|B
Noda|B
Yui|B|f
Iwasawa Masami|B|f
Shiina|B|f
Takamatsu|B
Matsushita|B
TK|B
Fujimaki|B
Ooyama|B
Shiina Sensei|B|f
Yusa|B|f
Ooyama Gym|B
Kanade Angel|B|f
Yui Girls Dead Monster|B|f
Iwasawa|B|f
Hisako|B|f
Hisako Kageyama|B|f
Yurippe|B|f
Otonashi|B
Hinata|B
Tenshi|B|f
Angel Player|B|f
Girl Dead Monster|B|f
Dead Monster|B|f
God Chaa|B
Chaa|B
Matsushita 5-dan|B
Takamatsu Suit|B

# Overlord
Shalltear Bloodfallen|S|f
Demiurge|A
Cocytus|A
Narberal Gamma|A|f
Aura Bella Fiora|A|f
Mare Bello Fiore|A
Sebas Tian|A
Albedo Guardian|B|f
Momonga|B
Clementine|B|f
Pandora's Actor|B
Gazef Stronoff|A
Climb|B
Brain Unglaus|B
Lakyus|B|f
Evileye|B|f
Tia|B|f
Tina|B|f
Gagaran|B|f
Ninya|B|f
Renner Theiere Chardelon Ryle Vaiself|B|f
Zesshi Zetsumei|B|f
Jircniv Rune Farlord El-Nix|B
Neia Baraja|B|f
Lupusregina Beta|B|f
Yuri Alpha|B|f
Entoma Vasilissa Zeta|B|f
Solution Epsilon|B|f
CZ2128 Delta|B|f
Pestonya Shimobe Wanko|B|f
Lupus|B|f
Entoma|B|f
Solution|B|f
CZ|B|f
Pestonya|B|f
Victim|B
Ainz Momonga|B
Nabe|B|f
Nabe Adventurer|B|f
Sebas|B
Gargantua|B
Hamsuke|B
Shizu|B|f
Succubus|B|f
Mare|B
Aura|B|f
Albedo Wings|B|f
Ainz Gown|B
Albedo Overlord|B|f
Shalltear Vampire|B|f

# That Time I Got Reincarnated as a Slime
Rimuru Tempest|S
Milim Nava|S|f
Shuna|A|f
Shion|A|f
Benimaru|A
Diablo|A
Veldora Tempest|S
Hakurou|B
Souei|A
Ranga|B
Gobta|B
Gabiru|B
Hinata Sakaguchi|A|f
Ciel|S|f
Guy Crimson|S
Ramiris|B|f
Carrera|B|f
Testarossa|B|f
Ultima|B|f
Soka|B
Gelmud|B
Clayman|A
Yuuki Kagurazaka|A
Hakuro|B
Kurobe|B
Geld|B
Rigurd|B
Rigur|B
Treyni|B|f
Dryas|B
Veldra|B
Velgrynd|S|f
Veldanava|S
Luminous Valentine|A|f
Dagruel|B
Gazel Dwargo|B
Vesta|B|f
Elmesia|B|f
Kaijin|B
Hinata|B|f
Shizue Izawa|B|f
Shizu Izawa|B|f
Masayuki Hori|B
Masayuki|B
Eren|B|f
Falmuth|B
Shuna Princess|B|f
Shion Secretary|B|f
Benimaru Fire|B
Souei Ninja|B
Diablo Black|B
Rimuru Slime|B
Rimuru Demon Lord|B
Milim Dragonoid|B|f
Ciel Wisdom|B|f
Ramiris Fairy|B|f

# The Rising of the Shield Hero
Naofumi Iwatani|S
Raphtalia|S|f
Filo|A|f
Motoyasu Kitamura|B
Itsuki Kawasumi|B
Ren Amaki|B
Myne Sophia|B|f
Malty Melromarc|B|f
Melty Melromarc|A|f
Queen Mirelia|B|f
Eclair Seaetto|B|f
Sadina|B|f
Sadeena|B|f
Shildina|B|f
Glass|A|f
Rishia Ivyred|B|f
Ost Horai|B|f
Kizuna Kazayama|B|f
Therese Alexandrite|B|f
Atla|B|f
Fohl|B
Elena|B|f
Elena Hurdlet|B|f
Naofumi Shield|B
Raphtalia Sword|B|f
Filo Filolial|B|f
Filolial|B
Ost|B|f
Cal Mira|B
Cal|B
Ren|B
Itsuki|B
Motoyasu|B
Melty|B|f
Malty|B|f
Myne|B|f

# No Game No Life
Sora|S
Shiro|S|f
Stephanie Dola|A|f
Jibril|S|f
Izuna Hatsuse|A|f
Tet|A
Schwi|A|f
Riku Dola|B
Fiel Nirvalen|B|f
Chlammy Zell|B|f
Kurami Zell|B|f
Plum Strauss|B|f
Dora|B
Ino Hatsuse|B
Miko|B|f
Steph|B|f
Sora Blank|B
Shiro Blank|B|f
Blank|B
Jibril Angel|B|f
Izuna|B|f
Stephanie|B|f
Tet God|B
Siegfried Strauss|B
Albert|B
Azril|B
Ex-Machina|B
Elf|B|f
Flugel|B|f
Dhampir|B|f
Werebeast|B|f
Imanity|B
Phantasma|B
Old Deus|B
Elkia|B
Disboard|B
Sora and Shiro|B
Tet One True God|B
Michi|B

# Is It Wrong to Try to Pick Up Girls in a Dungeon?
Bell Cranel|S
Hestia|S|f
Ais Wallenstein|S|f
Lefiya Viridis|A|f
Ryu Lion|A|f
Eina Tulle|A|f
Lili Lilluca|A|f
Welf Crozzo|B
Hephaistos|A|f
Freya|S|f
Haruhime Sanjouno|A|f
Mikoto Yamato|B|f
Tione Hyrute|A|f
Tiona Hyrute|A|f
Aiz|B|f
Loki|A|f
Finn Deimne|A
Riveria Ljos Alf|A|f
Gareth Landrock|B
Bete Loga|B
Ottar|S
Syr Flova|B|f
Anya Flomer|B|f
Chloe Lolo|B|f
Cassandra Ilios|B|f
Daphne Lauros|B|f
Asfi Al Andromeda|B|f
Takemikazuchi|B
Ishtar|B|f
Phryne Jamil|B|f
Hermes|B
Ouranos|B
Fels|B
Apollo|B
Dionysus|B
Ganesha|B
Hachiman|B
Miach|B
Nahza|B|f
Bell Argonaut|B
Hestia Knife|B|f
Ais Sword Princess|B|f
Lefiya Wise Maiden|B|f
Riveria|B|f
Tione|B|f
Tiona|B|f
Finn|B
Gareth|B
Bete|B
Ottar Boar|B

# Your Lie in April
Kousei Arima|S
Kaori Miyazono|S|f
Tsubaki Sawabe|A|f
Ryota Watari|B
Emi Igawa|B|f
Takeshi Aiza|B
Nagi Aiza|B|f
Hiroko Seto|B|f
Saki Arima|B|f
Kousei|B
Kaori|B|f
Tsubaki|B|f
Ryota|B
Emi|B|f
Takeshi|B
Nagi|B|f
Hiroko|B|f
Saki|B|f

# Weathering with You
Hina Amano|S|f
Hodaka Morishima|S
Nagi Amano|B
Keisuke Suga|B
Natsumi|B|f
Hina|B|f
Hodaka|B
Nagi|B
Suga|B
Natsumi Suga|B|f
Hina Sunshine|B|f
Hodaka Runaway|B

# Suzume
Suzume Iwato|S|f
Souta Munakata|A
Tamaki Iwato|B|f
Daijin|A
Chika Amabe|B|f
Rumi Ninomiya|B|f
Tsubame|B|f
Suzume|B|f
Souta|B
Tamaki|B|f
Daijin Cat|B
Chika|B|f
Rumi|B|f
Tsubame Hmmm|B|f

# Studio Ghibli
Totoro|S
Chihiro Ogino|S|f
Haku|S
Kiki|S|f
Howl Jenkins Pendragon|S
Sophie Hatter|A|f
San|S|f
Ashitaka|A
Nausicaa|S|f
Ponyo|A|f
Sosuke|B
Calcifer|A
No-Face|A
Satsuki Kusakabe|A|f
Mei Kusakabe|A|f
Arrietty|A|f
Porco Rosso|A
Sheeta|A|f
Pazu|B
Yubaba|A|f
Zeniba|B|f
Lin|B|f
Kamaji|B
Boh|B
Soot Sprites|B
Catbus|A
Lady Eboshi|A|f
Moro|A|f
Princess Mononoke|B|f
Jigo|B
Kodama|B
Nausicaa Valley|B|f
Kushana|B|f
Asbel|B
Teto|B
Mehve|B
Ohmu|B
Yupa|B
Mito|B
Nausicaa Princess|B|f
Seita|A
Setsuko|A|f
Taeko|B|f
Anne|B|f
Marnie|B|f
Kaguya-hime|S|f
Princess Kaguya|B|f
Kazuo|B
Ponyo Fish|B|f
Fujimoto|B
Granmamare|B|f
Lisa|B|f
Koichi|B
Sosuke Ponyo|B
Ponyo Girl|B|f
Mei Totoro|B|f
Satsuki|B|f

# Pokémon
Ash Ketchum|S
Pikachu|S
Misty|A|f
Brock|A
Gary Oak|A
Jessie|B|f
James|B
Dawn|B|f
May|B|f
Serena|B|f
Cynthia|S|f
Lillie|B|f
Charizard|S
Eevee|A
Gengar|A
Meowth Team Rocket|B
Lucario|A
Mewtwo|S
Mew|A
Snorlax|A
Jigglypuff|B
Bulbasaur|B
Squirtle|B
Charmander|B
Psyduck|B
Gyarados|B
Greninja|S
Gardevoir|A|f
Lapras|B
Dragonite|A
Blastoise|A
Venusaur|A
Togepi|B
Vulpix|B
Ninetales|B
Arcanine|B
Magikarp|B
Umbreon|B
Espeon|B
Sylveon|B
Mimikyu|B
Giovanni|A
Professor Oak|B
Nurse Joy|B|f
Officer Jenny|B|f
Bonnie|B|f
Iris|B|f
Cilan|B
Clemont|B
Korrina|B|f
Lusamine|B|f
Gladion|B
Hau|B
Mallow|B|f
Lana|B|f
Kiawe|B
Sophocles|B
Goh|B
Chloe|B|f
Leon|S
Raihan|B
Piers|B
Marnie Pokemon|B|f
Nessa|B|f
Gordie|B
Bede|B
Hop|B
Rose|B
Oleana|B|f
Lisia|B|f
Diantha|A|f
Wallace|A
Steven Stone|A
Red|S
Blue|A
Green|B|f
Lance|A
Cynthia Champion|B|f
Alder|B
Iris Champion|B|f
Dawn Piplup|B|f
Chimchar|B
Turtwig|B
Piplup|B
Infernape|B
Empoleon|B
Torterra|B
Garchomp|A
Rayquaza|S
Arceus|S
Dialga|A
Palkia|A
Giratina|A

# Sailor Moon
Ami Mizuno|A|f
Rei Hino|A|f
Makoto Kino|A|f
Minako Aino|A|f
Mamoru Chiba|A
Haruka Tenoh|S|f
Michiru Kaioh|S|f
Setsuna Meioh|A|f
Hotaru Tomoe|B|f
Chibiusa|B|f
Sailor Mercury|B|f
Sailor Mars|B|f
Sailor Jupiter|B|f
Sailor Venus|B|f
Sailor Moon|S|f
Tuxedo Mask|B
Sailor Uranus|B|f
Sailor Neptune|B|f
Sailor Pluto|B|f
Sailor Saturn|B|f
Sailor Chibi Moon|B|f
Sailor Star Fighter|B|f
Sailor Star Maker|B|f
Sailor Star Healer|B|f
Sailor Galaxia|S|f
Queen Beryl|A|f
Queen Serenity|B|f
Prince Endymion|B
Zoisite|B
Kunzite|B
Jadeite|B
Nephrite|B
Sailor Mini Moon|B|f
Black Lady|B|f
Pegasus|B
Helios|B
Diamond|B
Sapphire|B
Emerald|B|f
Rubeus|B
Wiseman|B
Mimete|B|f
Hawk's Eye|B
Tiger's Eye|B
Fish Eye|B
Pharaoh 90|B
Eudial|B|f
Mimete Sailor|B|f
Tellu|B|f
Cyprine|B|f
Viluy|B|f
Cooan|B|f
Prisma|B|f
Kaolinite|B|f
Sailor Aluminum Siren|B|f

# Cardcaptor Sakura
Tomoyo Daidouji|S|f
Syaoran Li|S
Kero|S
Yue|A
Touya Kinomoto|A
Meiling Li|B|f
Yukito Tsukishiro|B
Eriol Hiiragizawa|A
Kaho Mizuki|B|f
Nakuru Akizuki|B|f
Spinel Sun|B
Ruby Moon|B|f
Rika Sasaki|B|f
Chiharu Mihara|B|f
Naoko Yanagisawa|B|f
Takashi Yamazaki|B
Fujitaka Kinomoto|B
Nadeshiko Kinomoto|B|f
Sonomi Daidouji|B|f
Sakura Card Captor|B|f
Syaoran Clow|B
Clow Reed|S
Sakura Clear Card|B|f
Kero-chan|B
Kerberos|B
Yue Moon|B
Meiling|B|f
Yukito|B
Eriol|B
Kaho|B|f
Nakuru|B|f
Spinel|B
Ruby|B|f
Rika|B|f
Chiharu|B|f
Naoko|B|f
Yamazaki|B
Fujitaka|B
Nadeshiko|B|f
Sonomi|B|f
Clow|B
Sakura|B|f
Syaoran Cherry|B

# Inuyasha
Inuyasha|S
Kagome Higurashi|S|f
Sesshomaru|S
Miroku|A
Sango|A|f
Shippo|B
Kikyo|A|f
Naraku|S
Kagura|A|f
Kohaku|B
Rin|B|f
Kanna|B|f
Kouga|A
Kaede|B|f
Totosai|B
Jaken|B
Myoga|B
Kilala|B
Hiten|B
Menomaru|B
Bankotsu|A
Jakotsu|B
Suikotsu|B
Renkotsu|B
Kyokotsu|B
Mukotsu|B
Ginkotsu|B
Hakudoshi|B
Byakuya|B
Magatsuhi|B
Goshinki|B
Moryomaru|B
Tsubaki|B|f
Ayame|B|f
Hakkaku|B
Ginta|B
Sota Higurashi|B
Mama Higurashi|B|f
Grandpa Higurashi|B
Buyo|B
Hojo|B
Eri|B|f
Yuka|B|f
Ayumi|B|f
Kagome Archer|B|f
Inuyasha Half Demon|B
Inuyasha Demon|B
Inuyasha Tetsusaiga|B
Sesshomaru Lord|B
Sesshomaru Tenseiga|B
Naraku Spider|B

# Yu Yu Hakusho
Yusuke Urameshi|S
Kazuma Kuwabara|A
Hiei|S
Kurama|S
Genkai|A|f
Botan|A|f
Younger Toguro|A
Shinobu Sensui|S
Yukina|A|f
Keiko Yukimura|B|f
Koenma|B
Mukuro|A|f
Raizen|A
Yomi|A
Itsuki|B
Gouki|B
Chu|B
Jin|B
Shishiwakamaru|B
Rinku|B
Suzuka|B
Touya|B
Karasu|B
Bui|B
Zeru|B
Kuronue|B
Pu|B
Atsuko Urameshi|B|f
Shizuru Kuwabara|B|f
Yusuke Spirit Detective|B
Kuwabara Spirit Sword|B
Hiei Jagan|B
Kurama Youko|B
Genkai Master|B|f
Botan Ferry Girl|B|f
Toguro 100%|B
Sensui Sacred Energy|B
Yukina Ice Maiden|B|f
Keiko Girlfriend|B|f
Koenma Prince|B
Mukuro Demon|B|f

# Rurouni Kenshin
Himura Kenshin|S
Kaoru Kamiya|A|f
Sanosuke Sagara|A
Hajime Saito|S
Aoshi Shinomori|A
Megumi Takani|B|f
Yahiko Myojin|B
Makoto Shishio|S
Misao Makimachi|B|f
Seijuro Hiko|A
Soujiro Seta|A
Enishi Yukishiro|A
Tomoe Yukishiro|B|f
Shogo Amakusa|B
Udo Jin-e|B
Kamatari|B
Anji|B
Usui|B
Hyottoko|B
Fuji|B
Kurogasa|B
Chou|B
Gein|B
Saizuchi|B
Iwanbo|B
Akamatsu|B
Okina|B
Yumi Komagata|B|f
Cho Sawagejo|B
Kenshin Battosai|B
Kenshin Rurouni|B
Kaoru Dojo|B|f
Sanosuke Fighter|B
Saito Wolf|B
Aoshi Oniwabanshu|B
Megumi Doctor|B|f
Yahiko Student|B
Shishio Mummy|B
Misao Ninja|B|f
Hiko Seijuro|B
Soujiro Tenken|B
Enishi Revenge|B

# Slam Dunk
Hanamichi Sakuragi|S
Kaede Rukawa|S
Takenori Akagi|A
Hisashi Mitsui|A
Ryota Miyagi|A
Haruko Akagi|B|f
Kiyota Nobunaga|B
Maki Shinichi|A
Fujima Kenji|A
Sendoh Akira|A
Koshino Hiroaki|B
Uozumi Jun|B
Fukuda Kicchou|B
Sakuragi Gundan|B
Takamiya Yohei|B
Noma Chuichi|B
Okusu Mitsuru|B
Anzai Mitsuyoshi|B
Ayako|B|f
Kogure Kiminobu|B
Kainan|B
Shohoku|B
Shohoku Team|B
Ryonan|B
Shoyo|B
Hanagata|B
Sannoh|B
Sawakita Eiji|A
Kawata Masashi|B
Haruko|B|f
Akagi Takenori Gorilla|B
Rukawa Kaede Fox|B
Sakuragi Hanamichi Genius|B
Mitsui Hisashi Three|B
Miyagi Ryota Point|B
Ayako Manager|B|f

# Initial D
Takumi Fujiwara|S
Ryosuke Takahashi|S
Keisuke Takahashi|A
Bunta Fujiwara|A
Itsuki Takeuchi|B
Mako Sato|B|f
Sayuki|B|f
Natsuki Mogi|B|f
Kyoichi Sudo|B
Takeshi Nakazato|B
Shingo Nakamura|B
Wataru Akiyama|B
Iketani|B
Kenji|B
Seiji Iwaki|B
Mogi Natsuki|B|f
Tomoyuki Tachi|B
Kai Kogashiwa|B
Smiley Sakai|B
Toshiya Joshima|B
Kozo Hoshino|B
Jun Kaido|B
Shinji Inui|B
Mikio|B
Takumi AE86|B
Ryosuke FC|B
Keisuke FD|B
Bunta Tofu|B
Itsuki Gas|B

# Kuroko's Basketball
Tetsuya Kuroko|S
Taiga Kagami|S
Seijuro Akashi|S
Daiki Aomine|S
Ryota Kise|A
Shintaro Midorima|A
Atsushi Murasakibara|A
Satsuki Momoi|A|f
Kazunari Takao|B
Riko Aida|B|f
Junpei Hyuga|B
Teppei Kiyoshi|B
Shun Izuki|B
Koganei Shinji|B
Mitobe Rinnosuke|B
Tsuchida Satoshi|B
Kawahara Koichi|B
Fukuda Hiroshi|B
Furihata Kouki|B
Makoto Hanamiya|B
Shoichi Imayoshi|B
Wakamatsu Kosuke|B
Nijimura Shuzo|B
Reo Mibuchi|B
Kotaro Hayama|B
Chihiro Mayuzumi|B
Eikichi Nebuya|B
Hayama|B
Mibuchi|B
Nebuya|B
Mayuzumi|B
Kagami Taiga Ace|B
Kuroko Tetsuya Phantom|B
Akashi Seijuro Emperor|B
Aomine Daiki Ace|B
Kise Ryota Copy|B
Midorima Shintaro Three|B
Murasakibara Atsushi Center|B
Momoi Satsuki Manager|B|f
Hyuga Junpei Clutch|B
Kiyoshi Teppei Iron Heart|B
Izuki Shun Eagle Eye|B
Kasamatsu Yukio|B

# Fire Force
Shinra Kusakabe|S
Arthur Boyle|A
Maki Oze|A|f
Tamaki Kotatsu|A|f
Iris|A|f
Sho Kusakabe|B
Takehisa Hinawa|A
Benimaru Shinmon|S
Hibana|B|f
Vulcan Joseph|B
Licht|B
Haumea|B|f
Obi|B
Hinawa|B
Rekka Hoshimiya|B
Princess Hibana|B|f
Tamaki Lucky|B|f
Maki Oze Fire|B|f
Arthur Excalibur|B
Shinra Devil Foot|B
Sho Kusakabe Brother|B
Joker|B
Leonard Burns|B
Lisa Isaribi|B|f
Karim Flam|B
Tamaki Kotatsu Lucky|B|f
Mario Rossi|B
Victor Licht|B
Ohm|B
Evangelist|A
Dragon|B
Sister Iris|B|f

# Soul Eater
Maka Albarn|S|f
Soul Eater Evans|S
Black Star|S
Tsubaki Nakatsukasa|A|f
Death the Kid|S
Liz Thompson|A|f
Patty Thompson|A|f
Medusa Gorgon|A|f
Lord Death|A
Crona|A
Asura|B
Spirit Albarn|B
Marie Mjolnir|B|f
Stein Franken|A
Sid Barrett|B
Excalibur|B
Free|B
Eruka Frog|B|f
Mifune|B
Ox Ford|B
Harvar D. Eclair|B
Kim Diehl|B|f
Jacqueline O'Lantern|B|f
Kilik Rung|B
Ragnarok|B
Arachne Gorgon|A|f
Giriko|B
Mosquito|B
Eruka|B|f
Medusa|B|f
Maka|B|f
Soul|B
Kid|B
Liz|B|f
Patty|B|f
Tsubaki|B|f
Stein|B
Spirit|B
Marie|B|f
Sid|B
Mifune Samurai|B
Ox|B
Harvar|B
Kim|B|f
Jackie|B|f
Kilik|B
Arachne|B|f

# Noragami
Yato|S
Hiyori Iki|S|f
Yukine|A
Bishamon|S|f
Kofuku|A|f
Daikoku|B
Kazuma|B
Tomone|B|f
Nora|B|f
Nara|B
Ebisu|B
Tenjin|B
Rabo|B
Mayu|B|f
Kugaha|B
Kazuma Hanako|B
Hiiro|B
Kunimitsu|B
Sakura|B|f
Kuraha|B
Suzuha|B
Yato Name|B
Hiyori Cat Ears|B|f
Yukine Regalia|B
Bishamon War God|B|f
Kofuku Poverty|B|f
Daikoku Husband|B
Tomone Regalia|B|f
Ebisu Lucky|B
Tenjin Learning|B
Nora Stray|B
Yato Delivery|B
Hiyori Phantom|B|f
Yukine Sacred|B
Yato God|B
Bishamon Weapon|B|f

# Blue Exorcist
Rin Okumura|S
Yukio Okumura|A
Shiemi Moriyama|A|f
Mephisto Pheles|S
Shura Kirigakure|A|f
Ryuji Suguro|B
Renzo Shima|B
Izumo Kamiki|B|f
Konekomaru Miwa|B
Takara Tsurugi|B
Kuro|B
Satan|S
Shiro Fujimoto|A
Amaimon|A
Lucifer|A
Arthur Auguste Angel|A
Izumo|B|f
Konekomaru|B
Ryuji|B
Renzo|B
Shiemi|B|f
Shura|B|f
Yukio|B
Rin|B
Mephisto|B
Kuro Cat|B
Satan Father|B
Shiro|B
Amaimon Earth King|B
Lucifer Light King|B
Arthur|B
Mammon|B
Astaroth|B
Ugaro|B
Hachiro|B
Egyn|B
Nueé|B|f
Cheng|B
Iblis|B
Behemoth|B
Belphegor|B
Samael|B
Azazel|B
Iblis King|B
Seiichi|B
Neuhaus|B

# Seraph of the End
Yuichiro Hyakuya|S
Mikaela Hyakuya|S
Shinoa Hiiragi|A|f
Guren Ichinose|S
Krul Tepes|S|f
Mitsuba Sangu|B|f
Yoichi Saotome|B
Kimizuki Shigure|B
Shiho Kimizuki|B
Ferid Bathory|S
Crowley Eusford|A
Asuramaru|A
Mahiru Hiiragi|A|f
Shinya Hiragi|A
Sayuri Hanayori|B|f
Goshi Hiragi|B
Hiiragi Shinoa Squad|B|f
Lacus Welt|B
Horn Skuld|B|f
Chess Belle|B|f
Rene Simm|B
Kureto Hiiragi|A
Narumi|B
Shiho|B
Kimizuki|B
Yoichi|B
Mitsuba|B|f
Shinoa|B|f
Yuichiro|B
Mikaela|B
Guren|B
Krul|B|f
Ferid|B
Crowley|B
Asuramaru Demon|B
Mahiru|B|f
Shinya|B
Sayuri|B|f
Goshi|B
Lacus|B
Horn|B|f
Chess|B|f
Rene|B
Kureto|B

# Ouran High School Host Club
Haruhi Fujioka|S|f
Tamaki Suoh|S
Kyoya Ootori|S
Hikaru Hitachiin|A
Kaoru Hitachiin|A
Mitsukuni Haninozuka|A
Takashi Morinozuka|A
Renge Houshakuji|B|f
Ranka Fujioka|B|f
Yuzuru Suoh|B
Kasanoda Ritsu|B
Nekozawa Umehito|B
Misuzu Sakurazuka|B|f
Azusa Hitachiin|B
Mitsukuni|B
Takashi|B
Hikaru|B
Kaoru|B
Haruhi|B|f
Tamaki|B
Kyoya|B
Renge|B|f
Ranka|B|f
Kasanoda|B
Nekozawa|B
Ootori Yoshio|B
Ootori Akito|B
Ootori Fuyumi|B
Suoh Anne-Sophie|B|f
Hunny|B
Mori|B
Usa-chan|B
Bun-Bun|B
Reiko Kanazuki|B|f
Kuroneko|B

# Fruits Basket
Yuki Sohma|S
Shigure Sohma|A
Akito Sohma|A|f
Kagura Sohma|B|f
Rin Sohma|B|f
Hatori Sohma|B
Momiji Sohma|A
Hatsuharu Sohma|A
Kisa Sohma|B|f
Hiro Sohma|B
Ayame Sohma|B
Kureno Sohma|B
Ritsu Sohma|B
Tohru Honda Free|B|f
Kyoko Honda|B|f
Katsuya Honda|B
Arisa Uotani|B|f
Saki Hanajima|B|f
Machi Kuragi|B|f
Kakeru Manabe|B
Yuki Fan Club|B|f
Kazuma Sohma|B
Mitsuru|B
Kyo|B
Yuki|B
Shigure|B
Akito|B|f
Kagura|B|f
Rin|B|f
Hatori|B
Momiji|B
Hatsuharu|B
Kisa|B|f
Hiro|B
Ayame|B
Kureno|B
Ritsu|B
Arisa|B|f
Saki|B|f
Machi|B|f
Kakeru|B
Kazuma|B

# Kimi ni Todoke
Sawako Kuronuma|S|f
Shota Kazehaya|S
Ayane Yano|A|f
Chizuru Yoshida|A|f
Ryu Sanada|B
Kento Miura|B
Pin|B
Kurumi Ume|B|f
Ume Kurumi|B|f
Sawako|B|f
Kazehaya|B
Ayane|B|f
Chizuru|B|f
Ryu|B
Pin Teacher|B
Kurumi|B|f
Sadako|B|f
Sawako Sadako|B|f
Kazehaya Shota|B
Yano Ayane|B|f
Yoshida Chizuru|B|f
Sanada Ryu|B
Miura Kento|B
Ume|B|f
Kazehaya Dad|B
Kuronuma Dad|B
Kuronuma Mom|B|f

# Horimiya
Izumi Miyamura|S
Toru Ishikawa|A
Yuki Yoshikawa|A|f
Remi Ayasaki|A|f
Kyoko Hori Home|B|f
Sakura Kawai|B|f
Shu Iura|B
Sengoku|B
Sawada|B
Tanaka|B
Souta Hori|B
Sota Hori|B
Izumi|B
Toru|B
Yuki|B|f
Remi|B|f
Sakura|B|f
Shu|B
Sengoku Tomoki|B
Sawada Sayaka|B|f
Tanaka Kentarou|B
Hori Sota|B
Miyamura Izumi|B
Ishikawa Toru|B
Yoshikawa Yuki|B|f
Ayasaki Remi|B|f
Kawai Sakura|B|f
Iura Shu|B

# Rent-a-Girlfriend
Chizuru Mizuhara|S|f
Kazuya Kinoshita|A
Mami Nanami|A|f
Ruka Sarashina|A|f
Sumi Sakurasawa|A|f
Ruka Sarashina Real|B|f
Mami Nanami Real|B|f
Chizuru Ichinose|B|f
Kuriko Sarashina|B|f
Kibe|B
Chizuru Mizuhara Rental|B|f
Kazuya|B
Chizuru|B|f
Mami|B|f
Ruka|B|f
Sumi|B|f
Kuriko|B|f
Ruka Mother|B|f
Kinoshita Grandma|B|f
Kinoshita Mom|B|f
Kinoshita Dad|B

# Tonikawa: Over the Moon for You
Tsukasa Yuzaki|S|f
Nasa Yuzaki|A
Kaname Chitose|B|f
Sakura Kunai|B|f
Kaname|B|f
Sakura|B|f
Nasa|B
Tsukasa|B|f
Kaname Tomo|B|f
Sakura Tomo|B|f
Tsukasa Tonikaku|B|f
Nasa Hagoromo|B
Nasa Moon|B
Tsukasa Moon|B|f
Tomo|B
Yuzaki|B

# Nisekoi
Chitoge Kirisaki|S|f
Kosaki Onodera|S|f
Raku Ichijo|A
Marika Tachibana|A|f
Tsugumi Seishirou|A|f
Haru Onodera|B|f
Ruri Miyamoto|B|f
Shu Maiko|B
Claude|B
Ichijo Kyoko|B|f
Chitoge Lover|B|f
Kosaki|B|f
Raku|B
Marika|B|f
Tsugumi|B|f
Haru|B|f
Ruri|B|f
Maiko|B
Chitoge|B|f
Seishirou|B
Shu|B

# Yuru Camp△
Rin Shima|S|f
Nadeshiko Kagamihara|S|f
Chiaki Oogaki|B|f
Aoi Inuyama|B|f
Ena Saitou|B|f
Sakura Kagamihara|B|f
Rin|B|f
Nadeshiko|B|f
Chiaki|B|f
Aoi|B|f
Ena|B|f
Sakura|B|f
Akari Inuyama|B|f
Shima Rin|B|f
Kagamihara Nadeshiko|B|f
Oogaki Chiaki|B|f
Inuyama Aoi|B|f
Saitou Ena|B|f
Toki Saitou|B
Toki|B
Tanaka|B
Yamanashi|B

# A Silent Voice
Shoko Nishimiya|S|f
Shoya Ishida|S
Yuzuru Nishimiya|B|f
Naoka Ueno|B|f
Miki Kawai|B|f
Tomohiro Nagatsuka|B
Satoshi Mashiba|B
Miyoko Sahara|B|f
Kazuki Shimada|B
Pedro|B
Ito|B
Shouko|B|f
Shouya|B
Yuzuru|B|f
Naoka|B|f
Miki|B|f
Tomohiro|B
Satoshi|B
Miyoko|B|f
Kazuki|B
Maria Ishida|B|f
Ishida Maria|B|f
Nishimiya Shoko|B|f
Ishida Shoya|B

# Anohana
Menma|S|f
Jinta Yadomi|S
Naruko Anjo|A|f
Yukiatsu Matsuyuki|A
Tsuruko Tsurumi|A|f
Atsumu Matsuyuki|B
Poppo|B
Poppo Hisakawa|B
Anaru|B|f
Yukiatsu|B
Tsuruko|B|f
Atsumu|B
Jintan|B
Menma Ghost|B|f
Menma Meiko|B|f
Meiko Honma|B|f
Honma Meiko|B|f
Yadomi Jinta|B
Anjo Naruko|B|f
Matsuyuki Yukiatsu|B
Tsurumi Chiriko|B|f
Chiriko Tsurumi|B|f

# Mirai Nikki
Yuno Gasai|S|f
Yukiteru Amano|A
Minene Uryuu|A|f
Akise Aru|A
Reisuke Houjou|B
Tsubaki Kasugano|B|f
Marco Ikusaba|B
Keigo Kurusu|B
Ai Mikami|B|f
Mao Hirose|B
Kamado Ryuji|B
Yomotsu Hirasaka|B
Kuroji|B
Deus Ex Machina|B
Murmur|B|f
Muru Muru|B|f
Yuno|B|f
Yukiteru|B
Minene|B|f
Akise|B
Reisuke|B
Tsubaki|B|f
Marco|B
Keigo|B
Ai|B|f
Mao|B
Ryuji|B
Hirasaka|B
Kuroji Uro|B
Deus|B
Murmur Muru|B|f

# Higurashi: When They Cry
Rena Ryugu|S|f
Mion Sonozaki|S|f
Rika Furude|A|f
Satoko Hojo|A|f
Keiichi Maebara|A
Shion Sonozaki|S|f
Hanyu|S|f
Takano Miyo|A|f
Jirou Tomitake|B
Teppei Hojo|B
Akane Sonozaki|B|f
Oryou Sonozaki|B|f
Irie Kyosuke|B
Kuraudo Ooishi|B
Chie Rumiko|B|f
Kasai Tatsuyoshi|B
Rena|B|f
Mion|B|f
Rika|B|f
Satoko|B|f
Keiichi|B
Shion|B|f
Hanyu Oyashiro|B|f
Miyo|B|f
Tomitake|B
Teppei|B
Akane|B|f
Oryou|B|f
Irie|B
Ooishi|B
Chie|B|f
Kasai|B
Miyo Takano|B|f
Hinamizawa|B
Oyashiro|B

# Elfen Lied
Lucy|S|f
Nyu|S|f
Kouta|A
Yuka|A|f
Mayu|B|f
Nana|B|f
Kurama|B
Kaede|B|f
Bando|B
Mariko|B|f
Shirakawa|B
Anna|B|f
Kota|B
Nana Diclonius|B|f
Mayu Orphan|B|f
Lucy Diclonius|B|f
Nyu Innocent|B|f
Kouta Wedding|B
Yuka Cousin|B|f

# Fire Emblem
Marth|S
Lucina|S|f
Byleth|A
Edelgard von Hresvelg|S|f
Dimitri Alexandre Blaiddyd|S
Claude von Riegan|A
Rhea|B|f
Corrin|A
Tharja|B|f
Camilla|A|f
Lyn|A|f
Ike|S
Roy|A
Hilda Valentine Goneril|B|f
Chrom|A
Robin|A
Lissa|B|f
Sully|B|f
Sumia|B|f
Cordelia|B|f
Olivia|B|f
Cherche|B|f
Tiki|B|f
Nowi|B|f
Anna|B|f
Sothis|A|f
Hubert|B
Ferdinand|B
Linhardt|B
Caspar|B
Bernadetta|B|f
Dorothea|B|f
Petra|B|f
Ashe|B
Sylvain|B
Felix|B
Ingrid|B|f
Mercedes|B|f
Annette|B|f
Dedue|B
Lysithea|B|f
Marianne|B|f
Raphael|B
Leonie|B|f
Ignatz|B
Lorenz|B
Hanneman|B
Manuela|B|f
Seteth|B
Flayn|B|f
Cyril|B
Alois|B
Gilbert|B
Catherine|B|f
Shamir|B|f
Jeritza|B
Yuri Leclerc|B
Balthus|B
Constance|B|f
Hapi|B|f
Alm|A
Celica|A|f
Sigurd|B
Eliwood|B
Hector|B
Lyndis|B|f
Ephraim|A
Eirika|A|f
Seth|B
Ephraim Twin|B
Eirika Twin|B|f
Ike Radiant|B
Micaiah|B|f
Soren|B
Mist|B|f
Titania|B|f
Elincia|B|f
Lucia|B|f
Nephenee|B|f

# Final Fantasy
Cloud Strife|S
Tifa Lockhart|S|f
Aerith Gainsborough|S|f
Sephiroth|S
Barret Wallace|B
Yuffie Kisaragi|B|f
Zack Fair|A
Squall Leonhart|S
Rinoa Heartilly|A|f
Lightning|S|f
Noctis Lucis Caelum|A
Tidus|A
Yuna|S|f
Auron|A
Vincent Valentine|A
Red XIII|B
Cid Highwind|B
Cait Sith|B
Cloud Soldier|B
Tifa Fighter|B|f
Aerith Flower Girl|B|f
Sephiroth One-Winged Angel|B
Barret Gun Arm|B
Yuffie Ninja|B|f
Zack Hero|B
Squall Gunblade|B
Rinoa Sorceress|B|f
Lightning Farron|B|f
Noctis Prince|B
Tidus Blitzball|B
Yuna Summoner|B|f
Auron Guardian|B
Vincent Gun|B
Red XIII Beast|B
Cid Pilot|B
Cait Sith Fortune|B
Selphie Tilmitt|B|f
Quistis Trepe|B|f
Zell Dincht|B
Irvine Kinneas|B
Seifer Almasy|B
Laguna Loire|B
Kiros Seagill|B
Ward Zabac|B
Edea Kramer|B|f
Ultimecia|A|f
Rikku|B|f
Wakka|B
Lulu|B|f
Kimahri|B
Seymour Guado|B
Jecht|B
Braska|B
Paine|B|f
Gippal|B
Baralai|B
Vaan|B
Ashe|B|f
Balthier|B
Fran|B|f
Basch|B
Penelo|B|f
Vayne|B
Snow Villiers|B
Vanille|B|f
Sazh|B
Hope Estheim|B
Fang|B|f
Serah Farron|B|f
Prompto|B
Gladiolus|B
Ignis|B
Lunafreya|B|f
Ardyn|A
Cor Leonis|B
Aranea|B|f
Cindy|B|f
Iris Amicitia|B|f
Ravus|B
Jessie|B|f
Biggs|B
Wedge|B
Marlene|B|f
Elmyra|B|f
Hojo|B
Rufus Shinra|A
Reno|B
Rude|B
Tseng|B
Elena|B|f
Heidegger|B
Scarlet|B|f
Palmer|B
Shinra|B
Genesis Rhapsodos|A
Angeal Hewley|A
Lazard|B
Zack Fair Buster|B
Cloud Strife Mercenary|B
Sephiroth Remnant|B

# Kingdom Hearts
Sora|S
Riku|A
Kairi|A|f
Roxas|S
Axel|A
Xion|A|f
Namine|B|f
Donald Duck|A
Goofy|A
Mickey Mouse|A
Xehanort|A
Ansem|B
Xemnas|A
Saix|B
Demyx|B
Luxord|B
Marluxia|B
Larxene|B|f
Vexen|B
Zexion|B
Lexaeus|B
Xigbar|B
Xaldin|B
Terra|B
Aqua|A|f
Ventus|A
Vanitas|A
Master Eraqus|B
Lea|B
Isa|B
Ienzo|B
Even|B
Aeleus|B
Dilan|B
Braig|B
Xehanort Young|B
Mickey King|B
Minnie|B|f
Daisy|B|f
Pluto|B
Chip|B
Dale|B
Cloud KH|B
Leon KH|B
Yuffie KH|B|f
Aerith KH|B|f
Tifa KH|B|f
Sephiroth KH|B
Hades|B
Maleficent|A|f
Jack Skellington|B
Sally|B|f
Ariel|B|f
Belle|B|f
Aladdin|B
Jasmine|B|f
Genie|B
Jafar|B
Simba|B
Nala|B|f
Scar KH|B
Mulan|B|f
Shan Yu|B
Tarzan|B
Jane|B|f
Terk|B|f
Hercules|B
Meg|B|f
Philoctetes|B
Pete|B
Ursula|B|f
Captain Hook|B
Peter Pan|B
Tinker Bell|B|f
Wendy|B|f
Alice|B|f
Cheshire Cat|B
White Rabbit|B
Queen of Hearts|B|f
Mad Hatter|B
Stitch|B
Lilo|B|f
Jiminy Cricket|B

# Nintendo
Link|S
Zelda|S|f
Ganondorf|S
Mario|S
Luigi|A
Princess Peach|S|f
Bowser|A
Samus Aran|S|f
Kirby|S
Fox McCloud|A
Isabelle|A|f
Princess Daisy|B|f
Rosalina|A|f
Toad|B
Yoshi|A
Wario|B
Waluigi|B
Donkey Kong|A
Diddy Kong|B
Captain Falcon|B
Ness|B
Lucas|B
Olimar|B
Pit|B
Palutena|B|f
Dark Pit|B
Meta Knight|A
King Dedede|B
Marth Smash|B
Ike Smash|B
Little Mac|B
Villager|B
Tom Nook|B
KK Slider|B
Mabel|B|f
Sable|B|f
Celeste|B|f
Blathers|B
Resetti|B
Isabelle Animal Crossing|B|f
Sheik|A|f
Midna|S|f
Impa|B|f
Urbosa|B|f
Mipha|A|f
Revali|B
Daruk|B
Riju|B|f
Sidon|B
Tulin|B
Yunobo|B
Teba|B
Paya|B|f
Purah|B|f
Robbie|B
Kass|B
Beedle|B
Hestu|B
Sonic|S
Tails|A
Knuckles|A
Shadow the Hedgehog|S
Amy Rose|A|f
Rouge the Bat|A|f
Dr. Eggman|A
Cream the Rabbit|B|f
Silver the Hedgehog|B
Blaze the Cat|A|f
Big the Cat|B
Metal Sonic|B
Espio|B
Vector|B
Charmy Bee|B
Omega|B
Sticks|B|f
Maria Robotnik|B|f
Gerald Robotnik|B
Chaos|B
Tikal|B|f
Sally Acorn|B|f
Cosmo|B|f
Emerl|B

# Street Fighter
Ryu|S
Ken Masters|S
Chun-Li|S|f
Cammy White|A|f
Guile|A
Juri Han|A|f
Akuma|S
M. Bison|S
Blanka|B
Dhalsim|B
E. Honda|B
Zangief|A
Sagat|A
Vega|B
Balrog|B
Dee Jay|B
T. Hawk|B
Fei Long|B
Cody|B
Guy|B
Sakura Kasugano|A|f
Karin Kanzuki|B|f
Rose|B|f
Dan Hibiki|B
Gen|B
Rainbow Mika|B|f
Laura Matsuda|B|f
Poison|B|f
Elena|B|f
Lucia|B|f
Luke|B
Jamie|B
Kimberly|B|f
Marisa|B|f
Manon|B|f
JP|B
Lily|B|f
Rashid|B
A.K.I.|B|f
Ed|B
Menat|B|f
Falke|B|f
Kolin|B|f
Abigail|B
Necalli|B
Rashid Wind|B
Zeku|B
G|B
Kage|B
Urien|B
Gill|B
Alex|B
Dudley|B
Ibuki|B|f
Makoto|B|f
Yun|B
Yang|B
Hugo|B
Oro|B
Q|B
Remy|B
Sean|B
Twelve|B
Necro|B
Effie|B
Seth|B
Akuma Raging Demon|B
Ryu Hadoken|B
Ken Shoryuken|B
Chun-Li Spinning Bird Kick|B|f
Cammy Spiral Arrow|B|f
Guile Sonic Boom|B
Juri Fuhajin|B|f
M. Bison Psycho Power|B
Blanka Electric Thunder|B
Dhalsim Yoga Fire|B
Zangief Spinning Piledriver|B
Sagat Tiger Shot|B
Sakura Shunpukyaku|B|f

# Mortal Kombat
Scorpion|S
Sub-Zero|S
Raiden|A
Liu Kang|A
Sonya Blade|A|f
Johnny Cage|A
Kitana|S|f
Mileena|A|f
Jade|A|f
Kano|B
Goro|A
Shang Tsung|A
Shao Kahn|S
Baraka|B
Reptile|A
Noob Saibot|A
Jax Briggs|B
Kung Lao|A
Smoke|B
Cassie Cage|B|f
Jacqui Briggs|B|f
Kenshi|B
Quan Chi|A
Sindel|B|f
Shinnok|A
Kotal Kahn|B
Erron Black|B
D'Vorah|B|f
Ermac|B
Rain|B
Stryker|B
Nightwolf|B
Sheeva|B|f
Motaro|B
Kintaro|B
Tanya|B|f
Frost|B|f
Skarlet|B|f
Cyrax|B
Sektor|B
Jarek|B
Takeda|B
Kung Jin|B
Cetrion|B|f
Kronika|A|f
Geras|B
Havik|B
Nitara|B|f
Li Mei|B|f
Fujin|B
Hanzo Hasashi|A
Bi-Han|A
Kuai Liang|A
Kabal|B
Sareena|B|f
Ashrah|B|f
Hsu Hao|B
Kollector|B
Onaga|B
Blaze|B
Daegon|B
Moloch|B
Drahmin|B
Fujin Wind|B
Raiden Thunder God|B
Liu Kang Dragon|B
Johnny Cage Movie Star|B
Sonya Special Forces|B|f
Kitana Edenian|B|f
Mileena Tarkatan|B|f
Jade Bodyguard|B|f
Scorpion Hellfire|B
Sub-Zero Cryomancer|B

# Tekken
Jin Kazama|S
Kazuya Mishima|S
Heihachi Mishima|S
Nina Williams|A|f
Xiaoyu Ling|A|f
Paul Phoenix|B
Law|B
King|B
Yoshimitsu|A
Eddy Gordo|B
Anna Williams|B|f
Lili|A|f
Asuka Kazama|A|f
Jun Kazama|A|f
Devil Jin|A
Kuma|B
Panda|B
Bryan Fury|B
Lars Alexandersson|B
Alisa Bosconovitch|A|f
Leo Kliesen|B|f
Julia Chang|B|f
Marduk|B
Hwoarang|A
Steve Fox|B
Armor King|B
Roger Jr.|B
Wang Jinrei|B
Bob|B
Zafina|B|f
Raven|B
Lei Wulong|B
Feng Wei|B
Ganryu|B
Kunimitsu|B|f
Michelle Chang|B|f
Christie Monteiro|B|f
Miguel Rojo|B
Craig Marduk|B
Baek Doo San|B
Jack-7|B
Gigas|B
Azazel|B
Ogre|A
True Ogre|A
Angel|B|f
Devil|A
Kazumi Mishima|B|f
Jinpachi Mishima|B
Katarina Alves|B|f
Claudio Serafino|B
Shaheen|B
Josie Rizal|B|f
Gigas Giant|B
Dragunov|B
Jin Devil|B
Kazuya Devil|B
Heihachi Fist|B

# Resident Evil
Leon S. Kennedy|S
Jill Valentine|S|f
Claire Redfield|A|f
Ada Wong|S|f
Albert Wesker|S
Chris Redfield|A
Rebecca Chambers|B|f
Barry Burton|B
Carlos Oliveira|B
Nemesis|A
Mr. X|A
Lady Dimitrescu|S|f
Ethan Winters|B
Mia Winters|B|f
Rose Winters|B|f
Chris Redfield BSAA|B
Sheva Alomar|B|f
Jake Muller|B
Sherry Birkin|B|f
Ashley Graham|B|f
Luis Sera|B
Ramon Salazar|B
Osmund Saddler|B
Krauser|B
Hunk|B
Tyrant|B
Birkin|B
William Birkin|B
Annette Birkin|B|f
Alexia Ashford|B|f
Alfred Ashford|B
Steve Burnside|B
Wesker Superhuman|B
Lady D|B|f
Bela Dimitrescu|B|f
Cassandra Dimitrescu|B|f
Daniela Dimitrescu|B|f
Mother Miranda|A|f
Karl Heisenberg|A
Donna Beneviento|B|f
Salvatore Moreau|B
Angie|B|f
Pope Beneviento|B
Ethan Heroes|B
Mia Fugitive|B|f
Jack Baker|A
Marguerite Baker|B|f
Lucas Baker|B
Zoe Baker|B|f
Eveline|A|f
Alan Wake|B
Rachel Foley|B|f
Moira Burton|B|f
Natalia Korda|B|f
Neil Fisher|B
Gabriel|B
Nemesis T-Type|B
Mr. X T-103|B
Leon Mercenary|B
Jill Valentine Cop|B|f
Claire Student|B|f
Ada Spy|B|f

# Metal Gear
Solid Snake|S
Raiden MGS|A
Revolver Ocelot|A
Big Boss|S
Liquid Snake|A
Otacon|A
Meryl Silverburgh|B|f
Psycho Mantis|A
Sniper Wolf|A|f
The Boss|S|f
The End|B
The Fury|B
The Pain|B
The Sorrow|B
Vamp|B
Fortune|B|f
Fatman|B
Solidus Snake|A
Olga Gurlukovich|B|f
Rosemary|B|f
Roy Campbell|B
Mei Ling|B|f
Naomi Hunter|B|f
Gray Fox|A
Vulcan Raven|B
Decoy Octopus|B
Johnny Sasaki|B
Nastasha Romanenko|B|f
Dr. Hal Emmerich|B
Kazuhira Miller|A
Quiet|S|f
Skull Face|A
Venom Snake|A
Paz Ortega Andrade|B|f
Huey Emmerich|B
Eli|B
Sahelanthropus|B
Metal Gear Rex|B
Metal Gear Ray|B
Snake Eater|B
Naked Snake|B
Big Boss Legend|B
Solid Snake Legend|B
Snake Sneaking|B
Raiden Cyborg Ninja|B
Ocelot Gunslinger|B
Meryl Soldier|B|f
Mantis Psychic|B
Wolf Sniper|B|f
Boss Mother|B|f
Fury Flame|B
Sorrow Dead|B
Pain Hornets|B

# Elden Ring & Dark Souls
Malenia|S|f
Ranni the Witch|S|f
Melina|A|f
Radahn|S
Morgott|A
Godfrey|A
Rennala|A|f
Mohg|A
Messmer|A
Millicent|B|f
Blaidd|A
Alexander|B
Iji|B
Gideon Ofnir|B
Fia|B|f
Dung Eater|B
Sellen|B|f
Roderika|B|f
Hewg|B
Kenneth Haight|B
D|B
Patches|B
Gurranq|B
Enia|B|f
Miquella|A
Marika|S|f
Godrick|B
Margit|B
Maliketh|A
Hoarah Loux|A
Radagon|A
Elden Beast|B
Tarnished|S
Dark Souls Chosen Undead|B
Solaire of Astora|S
Artorias|S
Ornstein|A
Smough|A
Gwyn|A
Gwynevere|B|f
Priscilla|B|f
Siegmeyer|B
Patches Dark Souls|B
Andre of Astora|B
Logan|B
Oscar|B
Anor Londo|B
Sif|A
Kalameet|B
Manus|B
Seath|B
Nito|B
Four Kings|B
Gwyndolin|B
Lautrec|B
Dragon Slayer Ornstein|B
Executioner Smough|B
Knight Artorias|B
Great Grey Wolf Sif|B
Solaire Sun|B
Praise the Sun|B
Gwyn Lord of Cinder|B
Lord of Cinder|B

# God of War
Kratos|S
Atreus|A
Freya GoW|B|f
Mimir|B
Brok|B
Sindri|B
Baldur|A
Thor GoW|A
Odin GoW|A
Tyr|B
Heimdall|B
Faye|B|f
Athena GoW|B|f
Zeus GoW|A
Poseidon GoW|B
Hades GoW|B
Ares GoW|A
Hercules GoW|B
Gaia GoW|B|f
Aphrodite GoW|B|f
Hermes GoW|B
Helios GoW|B
Kratos Ghost of Sparta|B
Kratos Norse|B
Atreus Loki|B
Freya Vanir|B|f
Mimir Head|B
Brok Blacksmith|B
Sindri Blacksmith|B
Baldur Invincible|B
Thor Thunder|B
Odin Allfather|B
Tyr War God|B
Heimdall Guardian|B
Faye Giantess|B|f
Athena Wisdom|B|f
Zeus King|B
Poseidon Sea|B
Hades Underworld|B
Ares War|B
Hercules Hero|B
Gaia Titan|B|f
Aphrodite Love|B|f
Hermes Messenger|B
Helios Sun|B

# The Last of Us
Joel Miller|S
Ellie Williams|S|f
Tess|B|f
Tommy Miller|B
Marlene|B|f
Abby Anderson|A|f
Dina|B|f
Jesse|B
Lev|B
Yara|B|f
Sarah Miller|B|f
Henry|B
Sam|B
Bill|B
Frank|B
David|B
Riley Abel|B|f
Ellie Guitar|B|f
Joel Smuggler|B
Tess Smuggler|B|f
Tommy Fireflies|B
Marlene Fireflies|B|f
Abby Wolf|B|f
Dina Farm|B|f
Jesse Patrol|B
Lev Seraphite|B
Yara Seraphite|B|f
Sarah Daughter|B|f
Henry Brother|B
Sam Brother|B
Bill Survivalist|B
Frank Partner|B
David Cannibal|B
Riley Abel Firefly|B|f
Clicker|B
Bloater|B
Runner|B
Stalker|B
Shambler|B
Infected|B
Cordyceps|B

# The Witcher
Geralt of Rivia|S
Yennefer of Vengerberg|S|f
Ciri|S|f
Triss Merigold|A|f
Dandelion|B
Vesemir|A
Eskel|B
Lambert|B
Zoltan Chivay|B
Roach|B
Emhyr var Emreis|A
Eredin|A
Jaskier|A
Cahir|B
Fringilla Vigo|B|f
Tissaia de Vries|B|f
Philippa Eilhart|B|f
Keira Metz|B|f
Shani|B|f
Anna Henrietta|B|f
Regis|B
Vilgefortz|B
Gaunter O'Dimm|A
Letho|B
Cirilla Fiona Elen Riannon|B|f
Calanthe|B|f
Cynthia|B|f
Radovid|B
Dijkstra|B
Roche|B
Iorveth|B
Saskia|B|f
Foltest|B
Henselt|B
Dettlaff|B
Syanna|B|f
Anna Henrietta Duchess|B|f
Geralt White Wolf|B
Ciri Lion Cub|B|f
Yennefer Sorceress|B|f
Triss Fire|B|f
Dandelion Bard|B
Jaskier Bard|B
Vesemir Mentor|B
Eskel Wolf|B
Lambert Wolf|B
Zoltan Dwarf|B
Roach Horse|B
Emhyr Emperor|B
Eredin Wild Hunt|B
Cahir Nilfgaard|B
Regis Vampire|B
Vilgefortz Mage|B

# Overwatch
Tracer|S|f
Widowmaker|S|f
Mercy|S|f
D.Va|S|f
Genji|S
Hanzo|A
Reaper|A
Soldier 76|A
Winston|A
Reinhardt|A
Zarya|A|f
Mei|A|f
Ana|B|f
Pharah|B|f
Symmetra|B|f
Sombra|A|f
Ashe|A|f
Kiriko|B|f
Echo|B|f
Moira|B|f
Brigitte|B|f
Junker Queen|B|f
Mauga|B
Lifeweaver|B
Illari|B|f
Ramattra|B
Lucio|B
Bastion|B
Torbjorn|B
Junkrat|B
Roadhog|B
Orisa|B|f
Baptiste|B
Sigma|B
Doomfist|B
Hammond|B
Cassidy|A
Zenyatta|A
Sojourn|B|f
Venture|B|f
Juno|B|f
Mizuki|B|f
Freja|B|f
Domina|B|f
Emre|B
Vendetta|B|f
Anran|B|f
Wuyang|B
Tracer Time Jumper|B|f
Widowmaker Sniper|B|f
Mercy Angel|B|f
D.Va Gamer|B|f
Genji Cyborg Ninja|B
Hanzo Archer|B
Reaper Wraith|B
Soldier 76 Vigilante|B
Winston Scientist|B
Reinhardt Crusader|B

# Arcane / League of Legends
Jinx|S|f
Vi|S|f
Caitlyn Kiramman|A|f
Jayce Talis|A
Viktor|A
Ekko|A
Silco|A
Mel Medarda|A|f
Ambessa Medarda|A|f
Ahri|S|f
Lux|A|f
Ashe LoL|B|f
Yasuo|A
Yone|A
Lee Sin|A
Katarina|A|f
Miss Fortune|B|f
Akali|B|f
Kai'Sa|B|f
Seraphine|B|f
Sett|B
Teemo|B
Garen|B
Darius|B
Lucian|B
Thresh|B
Zed|A
Evelynn|B|f
Camille|B|f
Irelia|B|f
Riven|B|f
Sona|B|f
Janna|B|f
Soraka|B|f
Nami|B|f
Leona|B|f
Diana|B|f
Syndra|B|f
Morgana|B|f
Kayle|B|f
Fiora|B|f
Jhin|B
Vayne|B|f
Ezreal|B
Draven|B
Warwick|B
Singed|B
Heimerdinger|B
Cassandra Kiramman|B|f
Isha|B|f
Sevika|A|f
Vander|A
Powder|B|f
Marcus|B
Benzo|B
Salo|B
Claggor|B
Mylo|B
Jinx Powder|B|f
Vi Enforcer|B|f
Caitlyn Sheriff|B|f
Jayce Hextech|B
Viktor Machine|B
Ekko Time|B
Silco Chemtech|B
Mel Councilor|B|f
Ambessa Warlord|B|f

# Valorant
Jett|S|f
Sage|A|f
Reyna|A|f
Phoenix|B
Sova|B
Omen|B
Killjoy|A|f
Raze|A|f
Viper|A|f
Cypher|B
Brimstone|B
Breach|B
Yoru|B
Neon|B|f
Fade|B|f
Chamber|B
Skye|B|f
Astra|B|f
Gekko|B
Clove|B|f
Harbor|B
KAY/O|B
Deadlock|B|f
Iso|B
Vyse|B|f
Tejo|B
Waylay|B|f
Jett Duelist|B|f
Sage Sentinel|B|f
Reyna Vampire|B|f
Phoenix Fire|B
Sova Hunter|B
Omen Shadow|B
Killjoy Genius|B|f
Raze Explosive|B|f
Viper Toxic|B|f
Cypher Spy|B
Brimstone Commander|B
Breach Rockets|B
Yoru Dimension|B
Neon Lightning|B|f
Fade Nightmare|B|f
Chamber Gun|B
Skye Nature|B|f
Astra Cosmic|B|f

# Undertale / Deltarune
Sans|S
Papyrus|S
Toriel|A|f
Frisk|A
Chara|A
Undyne|A|f
Asgore Dreemurr|B
Flowey|A
Mettaton|A
Alphys|B|f
Asriel Dreemurr|A
Napstablook|B
Muffet|B|f
Temmie|B
Kris|A
Susie|A|f
Ralsei|S
Noelle Holiday|B|f
Lancer|A
Queen|B|f
Spamton|A
Jevil|A
Berdly|B
Rouxls Kaard|B
Seam|B
Toby Fox|B
Sans Skeleton|B
Papyrus Skeleton|B
Toriel Goat Mom|B|f
Frisk Human|B
Chara Fallen Child|B
Undyne Fish Warrior|B|f
Asgore King|B
Flowey Flower|B
Mettaton Robot|B
Alphys Scientist|B|f
Asriel God of Hyperdeath|B
Napstablook Ghost|B
Muffet Spider|B|f
Kris Human|B
Susie Monster|B|f
Ralsei Prince|B
Lancer Prince|B
Queen Computer|B|f
Spamton NEO|B
Jevil Chaos|B

# Persona
Joker|S
Ann Takamaki|S|f
Makoto Niijima|S|f
Futaba Sakura|A|f
Haru Okumura|A|f
Yusuke Kitagawa|A
Ryuji Sakamoto|B
Goro Akechi|S
Kasumi Yoshizawa|B|f
Yu Narukami|S
Chie Satonaka|A|f
Yukiko Amagi|A|f
Rise Kujikawa|A|f
Naoto Shirogane|A|f
Teddie|B
Yosuke Hanamura|B
Kanji Tatsumi|B
Nanako Dojima|B|f
Minato Arisato|S
Aigis|S|f
Yukari Takeba|A|f
Fuuka Yamagishi|B|f
Junpei Iori|B
Akihiko Sanada|A
Mitsuru Kirijo|A|f
Shinjiro Aragaki|A
Ken Amada|B
Koromaru|B
Elizabeth|A|f
Margaret|B|f
Theodore|B
Igor|B
Lavenza|B|f
Sae Niijima|B|f
Sojiro Sakura|B
Ichiko Ohya|B|f
Tae Takemi|B|f
Chihaya Mifune|B|f
Hifumi Togo|B|f
Yuki Mishima|B
Caroline|B|f
Justine|B|f
Maruki Takuto|A
Hikari|B|f
Sumire Yoshizawa|B|f
Zenkichi Hasegawa|B
Marie|B|f
Ren Amamiya|B
Morgana Mona|B
Joker Phantom Thief|B
Skull|B
Panther|B|f
Queen|B|f
Oracle|B|f
Noir|B|f
Fox|B
Crow|B
Mona|B
Violet|B|f
Wolf|B
Persona 3 Protagonist|B
Persona 4 Protagonist|B
Persona 5 Protagonist|B
Orpheus|B
Thanatos|B
Izanagi|B
Arsene|B
Yoshitsune|B
Carmen|B|f
Milady|B|f
Kamu Susano-o|B
Hecate|B|f
Setanta|B
Zorro|B
Robin Hood|B
Captain Kidd|B
Johanna|B|f
Necronomicon|B
Messiah|B
Satanael|B
Raoul|B
Seiten Taisei|B
Anat|B|f
Prometheus|B
Hereward|B
Ariadne|B|f
Asterius|B
Cendrillon|B|f
Vanadis|B|f
Diana Persona|B|f
Palladion|B
Lucifer Persona|B
Metatron|B
Michael|B
Gabriel|B
Raphael|B
Uriel|B
Ose|B
Kaguya Persona|B|f
Hypnos|B
Nemesis|B|f
Bishop|B
Hanzo|B
Sandman|B
Jack Frost|B
Pyro Jack|B
Jack the Ripper Persona|B
Mara|B
Shiva|B
Isis|B|f
Hathor|B|f
Hel|B|f
Kali|B|f
Parvati|B|f
Lakshmi|B|f
Durga|B|f
Saraswati|B|f
Inanna|B|f
Ishtar Persona|B|f
Astarte|B|f
Ereshkigal Persona|B|f
Persephone|B|f
Demeter|B|f
Hera|B|f
Athena|B|f
Artemis Persona|B|f
Aphrodite|B|f
Hestia Persona|B|f
Hecate Persona|B|f
Selene|B|f
Eos|B|f
Nyx|B|f
Gaia|B|f
Rhea|B|f
Tiamat|B|f

# Genshin Impact
Raiden Shogun|S|f
Zhongli|S
Venti|S
Hu Tao|S|f
Ganyu|S|f
Keqing|A|f
Klee|A|f
Xiao|S
Kaedehara Kazuha|S
Furina|S|f
Nahida|S|f
Yae Miko|S|f
Kamisato Ayaka|S|f
Eula|A|f
Mona|A|f
Diluc|A
Albedo|A
Tartaglia|A
Wanderer|S
Neuvillette|S
Navia|A|f
Arlecchino|S|f
Lumine|A|f
Aether|A
Paimon|A|f
Nilou|B|f
Yelan|A|f
Shenhe|A|f
Xingqiu|B
Fischl|B|f
Jean Gunnhildr|A|f
Lisa Minci|B|f
Amber|B|f
Kaeya Alberich|B
Barbara|B|f
Razor|B
Noelle Genshin|B|f
Beidou|B|f
Ningguang|B|f
Xiangling|B|f
Xinyan|B|f
Chongyun|B
Qiqi|B|f
Diona|B|f
Sucrose|B|f
Bennett|B
Rosaria|B|f
Yanfei|B|f
Yoimiya|B|f
Sayu|B|f
Kujou Sara|B|f
Sangonomiya Kokomi|A|f
Thoma|B
Gorou|B
Itto|B
Kuki Shinobu|B|f
Shikanoin Heizou|B
Tighnari|B
Collei|B|f
Dori|B|f
Candace|B|f
Cyno|B
Layla|B|f
Nahida Dendro|B|f
Alhaitham|A
Kaveh|B
Faruzan|B|f
Dehya|B|f
Mika|B
Baizhu|B
Kaveh Architect|B
Lyney|B
Lynette|B|f
Freminet|B
Charlotte|B|f
Chevreuse|B|f
Gaming|B
Xianyun|B|f
Chiori|B|f
Clorinde|S|f
Sigewinne|B|f
Emilie|B|f
Kinich|B
Mualani|B|f
Kachina|B|f
Xilonen|B|f
Chasca|B|f
Ororon|B
Mavuika|S|f
Citlali|B|f
Lan Yan|B|f
Varesa|B|f
Iansan|B|f
Ifa|B
Skirk|S|f
Ineffa|B|f
Escoffier|B|f
Durin|B
Lauma|B|f
Flins|B
Aino|B|f
Nefer|B|f
Illuga|B

# Honkai: Star Rail
Kafka|S|f
Firefly|S|f
Acheron|S|f
Jingliu|S|f
Ruan Mei|S|f
Silver Wolf|A|f
Himeko|A|f
March 7th|A|f
Stelle|A|f
Dan Heng|A
Blade|S
Jing Yuan|A
Fu Xuan|A|f
Sparkle|S|f
Robin|S|f
Black Swan|A|f
Aventurine|S
Topaz|A|f
Seele|A|f
Bronya|A|f
Welt Yang|A
Clara|B|f
Gepard|B
Pela|B|f
Serval|B|f
Natasha|B|f
Sampo|B
Hook|B|f
Luka|B
Qingque|B|f
Tingyun|B|f
Yanqing|B
Bailu|B|f
Sushang|B|f
Yukong|B|f
Jade|A|f
Luocha|A
Argenti|A
Hanya|B
Misha|B
Gallagher|B
Boothill|A
Rappa|B|f
Yunli|B|f
Jiaoqiu|B
Feixiao|B|f
Moze|B
Lingsha|B|f
Fugue|B|f
Sunday|S
Ruan Mei Scholar|B|f
Dr. Ratio|S
Aglaea|S|f
Tribbie|B|f
Mydei|B
Castorice|S|f
Anaxa|B
Hyacine|B|f
Cipher|B|f
Phainon|S
Cyrene|B|f
Hysilens|B|f
Evernight|B|f
Dan Heng Imbibitor Lunae|B
Imbibitor Lunae|B
Fu Xuan Diviner|B|f
Kafka Stellaron Hunter|B|f
Blade Stellaron Hunter|B
Silver Wolf Hacker|B|f
Sam|B
Elio|B
Stellaron Hunter|B
Sparkle Masked Fool|B|f
Black Swan Memokeeper|B|f
Aventurine Gambler|B
Acheron Nihility|B|f
Jingliu Swordmaster|B|f
Firefly Sam|B|f
Ruan Mei Genius|B|f
Robin Songstress|B|f

# Zenless Zone Zero
Ellen Joe|S|f
Jane Doe|A|f
Nicole Demara|A|f
Anby Demara|A|f
Zhu Yuan|S|f
Hoshimi Miyabi|S|f
Lycaon|A
Belle|B|f
Wise|B
Billy Kid|B
Burnice White|A|f
Yanagi|B|f
Soukaku|B|f
Anton Ivanov|B
Ben Bigger|B
Corin Wickes|B|f
Grace Howard|B|f
Koleda Belobog|B|f
Lucy|B|f
Nekomata|B|f
Piper Wheel|B|f
Qingyi|B|f
Seth Lowell|B
Soldier 11|B|f
Caesar King|B
Rina|B|f
Alexandrina Sebastiane|B|f
Trigger|B
Vivian Banshee|B|f
Astra Yao|B|f
Evelyn Chevalier|B|f
Pulchra|B|f
Zhao|B
Harumasa|B
Yixuan|B|f
Ju Fufu|B|f
Hugo Vlad|B
Lighter|B
Dialyn|B|f
Ellen Ice|B|f
Jane Doe Zombie|B|f
Nicole Demara Greedy|B|f
Anby Sword|B|f
Zhu Yuan Police|B|f
Miyabi Frost|B|f
Lycaon Wolf|B
Belle Proxy|B|f
Wise Proxy|B
Billy Gun|B
Burnice Fire|B|f
Yanagi Ninja|B|f
Soukaku Ice|B|f
Anton Ivanov Mechanic|B
Ben Bigger Bear|B
Corin Wickes Maid|B|f
Grace Howard Engineer|B|f
Koleda Belobog Bull|B|f

# Azur Lane
Enterprise|S|f
Belfast|S|f
Akagi|A|f
Takao|A|f
Atago|A|f
Prinz Eugen|A|f
Bismarck|A|f
Illustrious|A|f
Taihou|A|f
Kaga|A|f
Amagi|A|f
Shinano|A|f
Kashino|B|f
Formidable|B|f
Sirius|B|f
Dido|B|f
Hood|B|f
Queen Elizabeth|B|f
Warspite|B|f
Vanguard|B|f
Montpelier|B|f
Cleveland|B|f
Laffey|B|f
Javelin|B|f
Z23|B|f
Ayanami|B|f
Unicorn|B|f
Essex|B|f
Hornet|B|f
Yorktown|B|f
Washington|B|f
North Carolina|B|f
Massachusetts|B|f
Independence|B|f
Roon|B|f
Friedrich der Grosse|B|f
Tirpitz|A|f
Graf Zeppelin|B|f
Admiral Hipper|B|f
Gneisenau|B|f
Scharnhorst|B|f
Nagato|B|f
Mutsu|B|f
Yamato|S|f
Musashi|A|f
Zuikaku|B|f
Shokaku|B|f
Hiryuu|B|f
Souryuu|B|f
Fusou|B|f
Yamashiro|B|f
Ise|B|f
Hyuuga|B|f
Kongou|B|f
Hiei Azur|B|f
Haruna|B|f
Kirishima|B|f
Mikasa|B|f
Taiho|B|f
Cheshire|B|f
Edinburgh|B|f
Glorious|B|f
Eagle|B|f
Hermes Azur|B|f
Ark Royal|B|f
Ranger|B|f
Saratoga|B|f
Lexington|B|f
Enterprise Silver Hair|B|f
Belfast Maid|B|f
Akagi Fox|B|f
Takao Nine|B|f
Atago Spear|B|f
Prinz Eugen Heavy|B|f
Bismarck Iron Blood|B|f
Illustrious Fair Maiden|B|f
Taihou Armored|B|f

# NieR
2B|S|f
9S|S
A2|S|f
Emil|B
Kainé|S|f
Nier|A
Yonah|B|f
Devola|B|f
Popola|B|f
Pascal|B
Anemone|B|f
Adam|B
Eve|B
Commander White|B|f
Operator 21O|B|f
Operator 6O|B|f
Jackass|B
Hegel|B
Fyra|B|f
Weiss|B
Grimoire Weiss|B
Devola Popola|B|f
Yorha 2B|B|f
Yorha 9S|B
Yorha A2|B|f
Yorha Commander|B|f
Yorha Android|B
Yorha Operator|B|f
Resistance Camp|B
Machine Lifeform|B
Eve Brother|B
Adam Brother|B
Simone|B|f
Engels|B
Hegel Machine|B
Pascal Village|B
Emil Head|B

# Bayonetta & Devil May Cry
Bayonetta|S|f
Jeanne|A|f
Cereza|B|f
Dante|S
Vergil|S
Nero|A
Lady|A|f
Trish|A|f
Nico|B|f
V|A
Kyrie|B|f
Morrison|B
Lucia|B|f
Sparda|A
Mundus|A
Credo|B
Agnus|B
Nelo Angelo|B
Beowulf|B
Cerberus|B
Griffon|B
Shadow|B
Nightmare|B
Phantom|B
Lady Mary|B|f
Arkham|B
Enzo|B
Patty|B|f
Dante Devil Trigger|B
Vergil Yamato|B
Nero Devil Bringer|B
Lady Kalina Ann|B|f
Trish Ice Queen|B|f
Nico Weapon Smith|B|f
V Poet|B
Bayonetta Witch|B|f
Jeanne Witch|B|f
Cereza Little|B|f
Luka|B
Rodin|B
Balder|B
Enzo Ferino|B
Luca|B
Rosario|B|f
Mephisto|B
Kat|B|f
Raiden|B
Sam|B
Monsoon|B
Sundowner|B
Jetstream Sam|B
Armstrong|B
Desperado|B
Mistral|B
Doktor|B

# Danganronpa
Makoto Naegi|A
Kyoko Kirigiri|S|f
Junko Enoshima|S|f
Monokuma|S
Byakuya Togami|A
Sayaka Maizono|B|f
Toko Fukawa|B|f
Aoi Asahina|B|f
Sakura Ogami|B|f
Celestia Ludenberg|B|f
Mondo Owada|B
Leon Kuwata|B
Hifumi Yamada|B
Kiyotaka Ishimaru|B
Chihiro Fujisaki|B
Yasuhiro Hagakure|B
Mukuro Ikusaba|B|f
Genocide Jack|B|f
Hajime Hinata|A
Nagito Komaeda|S
Chiaki Nanami|S|f
Mahiru Koizumi|B|f
Mikan Tsumiki|B|f
Ibuki Mioda|B|f
Peko Pekoyama|B|f
Fuyuhiko Kuzuryu|B
Teruteru Hanamura|B
Gundham Tanaka|B
Kazuichi Souda|B
Sonia Nevermind|B|f
Akane Owari|B|f
Nekomaru Nidai|B
Hiyoko Saionji|B|f
Ishimaru|B
Kaede Akamatsu|A|f
Shuichi Saihara|A
Kokichi Ooma|S
Maki Harukawa|A|f
Kaito Momota|A
Miu Iruma|B|f
Himiko Yumeno|B|f
Tsumugi Shirogane|B|f
Kirumi Tojo|B|f
Rantaro Amami|B
Ryoma Hoshi|B
Angie Yonaga|B|f
Gonta Gokuhara|B
Korekiyo Shinguji|B
Kaede|B|f
Shuichi|B
Kokichi|B
Maki|B|f
Kaito|B
Miu|B|f
Himiko|B|f
Tsumugi|B|f
Kirumi|B|f
Rantaro|B
Ryoma|B
Angie|B|f
Gonta|B
Korekiyo|B
Nagito|B
Chiaki|B|f
Hajime|B
Makoto|B
Kyoko|B|f
Junko|B|f
Byakuya|B
Monokuma Bear|B
Monomi|B|f
Monodam|B
Monotaro|B
Monosuke|B
Monokid|B
Monophanie|B|f
Usami|B|f

# Blue Archive
Hoshino Takanashi|S|f
Shiroko Sunaookami|S|f
Aru Rikuhachima|A|f
Yuuka Hayase|A|f
Arona|S|f
Plana|A|f
Hina Sorasaki|A|f
Mika Misono|A|f
Iori Shiromi|B|f
Yuzu Hanaoka|B|f
Haruna Kurodate|B|f
Mutsuki Asougi|B|f
Serika Kuromi|B|f
Nonomi Izayoi|B|f
Ayane Okusora|B|f
Hoshino|B|f
Shiroko|B|f
Serika|B|f
Nonomi|B|f
Ayane|B|f
Aru|B|f
Mutsuki|B|f
Kayoko Onikata|B|f
Haruka Kasumizawa|B|f
Hina|B|f
Ako Amau|B|f
Iori|B|f
Chinatsu Kayama|B|f
Koharu Shimoe|B|f
Hanako Urawa|B|f
Azusa Shirasu|B|f
Hifumi Takanashi|B|f
Mari Iochi|B|f
Sakurako Okusora|B|f
Hasumi Hanekawa|B|f
Tsurugi Kenzaki|B|f
Neru Mikamo|B|f
Asuna Ichinose|B|f
Karin Kakudate|B|f
Akane Sakurai|B|f
Toki Asuma|B|f
Rio Tsukatsuki|B|f
Noa Ushio|B|f
Yuuka|B|f
Koyuki Kuromi|B|f
Chise Kuzunoha|B|f
Seia Yurizono|B|f
Hoshino Shield|B|f
Shiroko Cyclist|B|f
Aru Outlaw|B|f
Yuuka Accountant|B|f
Arona Guide|B|f
Plana Guide|B|f
Hina Prefect|B|f
Mika Tea Party|B|f
Sensei|B

# Lycoris Recoil
Chisato Nishikigi|S|f
Takina Inoue|S|f
Mizuki Nakahara|B|f
Kurumi|A|f
Mika|B
Yoshimatsu|B
Majima|A
Shinji Yoshimatsu|B
Kusunoki|B
Robota|B
Fuki Harukawa|B|f
Sakura|B|f
Erika Kusunoki|B|f
Kusunoki Erika|B|f
Mizuki|B|f
Majima Shinjiro|B
Chisato|B|f
Takina|B|f
Nishikigi Chisato|B|f
Inoue Takina|B|f
Nakahara Mizuki|B|f
Cafe LycoReco|B
LycoReco|B
Yoshimatsu Shinji|B
Mika Kusunoki|B
Robota Robot|B
Fuki Harukawa Lycoris|B|f

# Black Lagoon
Rokuro Okajima|A
Revy|S|f
Balalaika|S|f
Dutch|A
Benny|B
Eda|B|f
Roberta|A|f
Shenhua|B|f
Sawyer the Cleaner|B|f
Chang Wu-Tsai|B
Luminita|B|f
Garcia Lovelace|B
Fabrice Lovelace|B|f
Gretel|B|f
Hansel|B
Yukio Washimine|B
Mr. Chang|B
Rock|B
Dutch Captain|B
Benny Mechanic|B
Revy Two Hands|B|f
Roberta Maid|B|f
Balalaika Hotel Moscow|B|f
Eda Nun|B|f
Shenhua Sword|B|f

# Gintama
Kagura|A|f
Shinpachi Shimura|A
Toshiro Hijikata|A
Sougo Okita|A
Kotaro Katsura|A
Shinsuke Takasugi|A
Otae Shimura|B|f
Elizabeth|B
Sadaharu|B
Isao Kondo|B
Tsukuyo|B|f
Sa-chan|B|f
Gintoki Sakata Shiroyasha|B
Hasegawa Taizo|B
Sakamoto Tatsuma|B
Kamui|A
Abuto|B
Umibozu|A
Utsuro|S
Nobume Imai|B|f
Matako Kijima|B|f
Tokuyama|B
Sarutobi Ayame|B|f
Hijikata Toshiro|B
Okita Sougo|B
Katsura Kotaro|B
Takasugi Shinsuke|B
Yagyu Kyubei|B|f
Yagyu Kyuubei|B|f
Shimura Tae|B|f
Shimura Shinpachi|B
Yato|B
Shiroyasha|B
Madao|B
Gintoki|B
Kagura Yato|B|f
Shinpachi|B
Hijikata|B
Okita|B
Katsura|B
Takasugi|B
Otae|B|f
Kondo|B
Tsukuyo Hinowa|B|f
Hinowa|B|f
Kamui Yato|B
Abuto Yato|B
Umibozu Yato|B
Utsuro Shadow|B
Gintoki Shirakujo|B
Gintoki Shiroyasha Roar|B

# Tokyo Mew Mew
Zakuro Fujiwara|A|f
Mint Aizawa|B|f
Lettuce Midorikawa|B|f
Pudding Fong|B|f
Masaya Aoyama|B
Ryou Shirogane|B
Keiichiro Akasaka|B
Kisshu|A
Pai|B
Taruto|B
Deep Blue|A
Blue Knight|B
Mew Ichigo|B|f
Mew Mint|B|f
Mew Lettuce|B|f
Mew Pudding|B|f
Mew Zakuro|B|f
Mew Berry|B|f
Mew Mew Power|B
Mew Aqua|B
Mew Project|B
Kisshu Alien|B
Pai Alien|B
Taruto Alien|B
Deep Blue Alien|B
Masaya Hero|B
Ryou Cafe|B
Keiichiro Chef|B

# Fruits & Misc Fan Favorites
Hatsune Miku|S|f
Kagamine Rin|A|f
Kagamine Len|A
Megurine Luka|A|f
Kaito|B
Meiko|B|f
Gumi|B|f
Hello Kitty|B|f
Chi|B|f
Doraemon|S
Nobita Nobi|B
Shizuka Minamoto|B|f
Gian|B
Suneo|B
Sazae-san|B|f
Anpanman|B
Astro Boy|A
Speed Racer|B
Voltron|B
Gundam Amuro Ray|A
Char Aznable|S
Kamille Bidan|B
Setsuna F. Seiei|B
Heero Yuy|A
Duo Maxwell|B
Wufei|B
Trowa Barton|B
Quatre Raberba Winner|B
Relena Peacecraft|B|f
Zechs Merquise|A
Lacus Clyne|A|f
Kira Yamato|A
Athrun Zala|A
Cagalli Yula Athha|B|f
Mu La Flaga|B
Murrue Ramius|B|f
Meyrin Hawke|B|f
Shinn Asuka|B
Lunamaria Hawke|B|f
Stellar Loussier|B|f
Gilbert Durandal|B
Rey Za Burrel|B
Orga Sabnak|B
Auel Neider|B
Sting Oakley|B
Cheshire Cat|B
Alice in Wonderland|B|f
Madoka|B|f
Homura|B|f
Kyubey Contract|B
Saber|A|f
Rin|B|f
Sakura|B|f
Archer|B
Lancer|B
Berserker|B
Rider|B|f
Caster|B|f
Assassin|B
Gilgamesh King|B
Medusa Rider|B|f
Atalanta Archer|B|f
`;

const NEKO = `
# Neko & Kemonomimi Collection
Tamamo Cat|A|f
Serval|A|f
Caracal|B|f
Chloe Lolo Neko|B|f
Neferpitou|S|f
Blake Belladonna|S|f
Morgana Persona|A
Catwoman|A|f
Chat Noir|A
Puss in Boots|A
Shampoo|A|f
Kyo Sohma|A
Nyanko-sensei|S
Matatabi|B
Happy Fairy Tail|B
Carla Fairy Tail|B|f
Pantherlily|B
Millianna Neko|B|f
Doraemon Cat Robot|A
Jiji|B
Muta|B
Luna Sailor Moon|B
Artemis Sailor Moon|B
Meowth|B
Cait Sith FF7|B
Ghislaine Neko|B|f
Chomusuke|A
Kuroneko|B
Tora|B
Miu|B|f
Mimi|B|f
Nyan|B
Mikan|B|f
Tama|B|f
Nekomata|B|f
Bakeneko|B|f
Maneki-neko|B
Black Cat|B
Calico|B|f
Tabby|B
Siamese|B|f
Persian|B
Sphynx|B
Munchkin|B
Ragdoll|B|f
Bengal|B
Scottish Fold|B
Maine Coon|B
Abyssinian|B
Russian Blue|B
Neko Maid|B|f
Neko Ninja|B|f
Neko Witch|B|f
Neko Idol|B|f
Neko Student|B|f
Neko Cafe|B|f
Neko Hoodie|B|f
Neko Kimono|B|f
Neko Angel|B|f
Neko Devil|B|f
Neko Princess|B|f
Neko Knight|B|f
Neko Mage|B|f
Neko Archer|B|f
Neko Assassin|B|f
Neko Pirate|B|f
Neko Samurai|B|f
Neko Detective|B|f
Neko Astronaut|B|f
Neko Singer|B|f
Neko Dancer|B|f
Neko Artist|B|f
Neko Gamer|B|f
Neko Streamer|B|f
Neko Baker|B|f
Neko Florist|B|f
Neko Nurse|B|f
Neko Doctor|B|f
Neko Teacher|B|f
Neko Fairy|B|f
Neko Mermaid|B|f
Neko Vampire|B|f
Neko Ghost|B|f
Neko Zombie|B|f
Neko Robot|B|f
Neko Cyborg|B|f
Neko Hacker|B|f
Neko Racer|B|f
Neko Skater|B|f
Neko Surfer|B|f
Neko Snowboarder|B|f
Neko Skier|B|f
Neko Camper|B|f
Neko Hiker|B|f
Neko Gardener|B|f
Neko Chef|B|f
Neko Barista|B|f
Neko Waitress|B|f
Neko Librarian|B|f
Neko Photographer|B|f
Neko Reporter|B|f
Neko Pilot|B|f
Neko Captain|B|f
Neko Commander|B|f
Neko Scientist|B|f
Neko Inventor|B|f
Neko Alchemist|B|f
Neko Priestess|B|f
Neko Shrine Maiden|B|f
`;

// ─────────────────────────────────────────────────────────────
//  Parser + export
// ─────────────────────────────────────────────────────────────
const RARITY_MAP = { S: "SSR", A: "SR", B: "R" };
const VALUE_BASE = { SSR: 5000, SR: 2000, R: 800 };
const VALUE_SPAN = { SSR: 1000, SR: 600, R: 400 };

function parseBlock(text, idStart, seenNames) {
  const chars = [];
  const waifuIds = [];
  let series = "Varios";
  let idx = 0;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      series = line.replace(/^#\s*/, "").trim();
      continue;
    }
    const [nameRaw, rarKey, flag] = line.split("|").map((x) => (x || "").trim());
    const id = idStart + idx++; // el ID se consume SIEMPRE → estable aunque haya duplicados
    const rarity = RARITY_MAP[rarKey];
    if (!nameRaw || !rarity) continue;
    const key = nameRaw.toLowerCase();
    if (seenNames.has(key)) continue; // nombre repetido → se ignora
    seenNames.add(key);
    const value = VALUE_BASE[rarity] + ((id * 37) % (VALUE_SPAN[rarity] / 100 + 1)) * 100;
    chars.push({ id, name: nameRaw, series, rarity, value });
    if (flag === "f") waifuIds.push(id);
  }
  return { chars, waifuIds };
}

/**
 * @param {Set<string>} existingNames nombres (en minúsculas) ya presentes en el bot
 */
function loadExtra(existingNames) {
  const seen = new Set(existingNames);
  const general = parseBlock(GENERAL, 1000, seen);
  const neko = parseBlock(NEKO, 300, seen);
  return {
    generalChars: general.chars,
    waifuIds: general.waifuIds,
    nekoChars: neko.chars,
  };
}

module.exports = { loadExtra };
