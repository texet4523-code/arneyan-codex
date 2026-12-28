/**
 * Marks (migrate.mjs textMark) of every older text these compendium entries had, back to the first release in the repo,
 * and of the Sorcerer's slot table: a copy that still matches one takes the new book's (HB 0.10.190 to 0.10.193).
 * "#n": a kit's nth feature. Written by build/old-words.mjs.
 */
export const OLD_WORDS = {
  "Compendium.arneyan.spells.Item.aVR2cXLXQ0BWLiPp": ["89e807","4ckuhl"],   // Acid Splash
  "Compendium.arneyan.spells.Item.TAqQ96j5co8Vtq66": ["1gmgu9e","xmc584","mqtsy7"],   // Disrupt Undead
  "Compendium.arneyan.spells.Item.g7JVPC4qBgN9tDjd": ["kmmjwo","13cns5a","43blgb"],   // Fire Bolt
  "Compendium.arneyan.spells.Item.29dk6LCLPoCXH5f9": ["ravdhr","vwsabp"],   // Phantasmal Jab
  "Compendium.arneyan.spells.Item.r2vR3PKImxaOBr87": ["8h92ta","16kigva","ambu3l"],   // Poison Spray
  "Compendium.arneyan.spells.Item.FN5mOou1WPLc6N88": ["4lu438","ar324b","14ran74"],   // Ray of Frost
  "Compendium.arneyan.spells.Item.agMJvaiGamnxmx1i": ["1ni6ure"],   // Sacred Flame
  "Compendium.arneyan.spells.Item.18uWMWP9KdzeD4Rj": ["1n3hpj8"],   // Storm Spark
  "Compendium.arneyan.spells.Item.sCwqRfBFAPfBGAWP": ["dd4spp"],   // Thorn Whip
  "Compendium.arneyan.spells.Item.5ZTZi9gOusBDiIL2": ["uh5aeh","1y1gart"],   // Toll the Dead
  "Compendium.arneyan.spells.Item.p12OgZA5RfWNBZoo": ["1bswjyp","1hltnr8"],   // Vicious Mockery
  "Compendium.arneyan.classes.Item.tC62gCJQupQ4nV9D": ["1ok8pf6","4imxn2","j5aoch","1holphw","3nxpe9","ul2gnw","1d2bi82","x5uifw","24baud","k6vn8m","1m52hxm","3o46z","1oxi7k8","186g6yl","13apvyg","1nj64v1","byxmfl","qaj8di","6z2rj5","9ayhaa","dde8c8","1odhtf2","1ar5pl8","1sbk1az","1sxchtt","1fcvgyo","17l6hbr","1chh7d3","tgkyrk","nnu9mn","1ep9a08"],   // Necromancer
  "Compendium.arneyan.classes.Item.8Le8ihRVsACE6YpP": ["19eewph","y805ve","11x8dn2","7fwfd","6vroyf","15kbhwa","1j67c0g","ul3gto","tsy0kx","l7ilhb","m5i9g2","1vc4ihr","1m6oq7w","1r4py7q","16i50xd","6w9va2","1qz99qf","gs29jh","mijvex","92urxk","420uz1","yk91lh","7kaub8","10tbnbm","8dacmt","7eptxz","aoe26t","1f18kwp"],   // Sorcerer
  "Compendium.arneyan.classes.Item.aybbZ1YTK5kL9LDw": ["1axyn5r","8agoez","v6ddpq","1ufdizy","nv94en","1ipp4qd","kc4zs1","11659jh","1dl5dlc","kq2j5j","klpysb","8xbopk","o1vnmk","1gvp7c3","9iyyla","gfc4d1","ldg5bi","1nmkhqq","y2vfzb","k4tbk1","1ym64d1","zec6jt","x4h2m9","18zci9y","vcegxj","1fww5q4","nzw65c"],   // Wizard
  "Compendium.arneyan.kits.Item.R09IYIsqfJ613bmw": ["z53j7y","yvbg95","100bdnt","hlbzio","nvlt4","5ebuy6","4prphk"],   // Draconic (Sorcerer)
  "Compendium.arneyan.kits.Item.R09IYIsqfJ613bmw#2": ["v7fsup","7eynu0","68xfan","1nxwru9"],   // Draconic (Sorcerer): Bloodline Awakening
  "Compendium.arneyan.kits.Item.pKqgl0RgApjf1WsV": ["1fsksfh","jg1r75","qdmdzl","y7cyuc","tk6trc","1r9ac7h","fgh5d8"],   // Wild-born (Sorcerer)
  "Compendium.arneyan.kits.Item.pKqgl0RgApjf1WsV#1": ["1mazfcz","xfq18","32r4j0","1e6te50"],   // Wild-born (Sorcerer): Bloodline Ability
  "Compendium.arneyan.kits.Item.pKqgl0RgApjf1WsV#2": ["sk86fr","12395u9","1rvim18"],   // Wild-born (Sorcerer): Bloodline Awakening
  "Compendium.arneyan.class-features.Item.BnpCGU9KMetxKMDo": ["uenf3t","374jll","18bhy82","4g0ycv","m3v48l","1xy14ow"],   // Overchannel
  "Compendium.arneyan.class-features.Item.gvKd75HauIn6SJPW": ["shrqh3","1yvxa51","16dsouo","ye5g2m"],   // Spell Use
  "Compendium.arneyan.spells.Item.n8TMmevXLiQJvt74": ["180ohu9","1mjpyrs","1pminga"],   // Cloudkill (HB 0.10.192)
  "Compendium.arneyan.spells.Item.xNEuYxVK1VbJlLbV": ["7kbk3c","57i9dr","b17zok"],   // Wall of Ice (HB 0.10.192)
  "Compendium.arneyan.class-features.Item.lVvX6o4C511L4e83": ["18ijdaa"],   // Ritual Scholar
  "Compendium.arneyan.equipment.Item.sciP7H4fUgxcCiR9": ["183zstc"],   // Spellbook, blank
  "Compendium.arneyan.equipment.Item.byXIDHswP3XWbkq6#unidentified": ["183zstc","132aoci"],   // Vacuous Grimoire (unidentified)
  "Compendium.arneyan.ancestries.Item.QHcNshKXNlrHuPdc": ["1esis08","1wbfe1u","1e7j77v","1eqmsnb","4kqmdh"],   // Automaton
  "Compendium.arneyan.ancestries.Item.QHcNshKXNlrHuPdc#Subtype: 1st Generation": ["9whjr0"],   // Automaton: Subtype: 1st Generation
  "Compendium.arneyan.ancestries.Item.iPA3up5l6ictxIjK": ["1cbv6md","1vgy0w9","u57wxp","aua9dg","6bmzpq","z5d1kv"],   // Dragonborn
  "Compendium.arneyan.ancestries.Item.iPA3up5l6ictxIjK#Draconic type": ["v3vf6x","9clmxn"],   // Dragonborn: Draconic type
  "Compendium.arneyan.ancestries.Item.ChXzUEV5uEj1Q3th": ["rk4ppu","pfme45","1ajxe9q","1q8nhns"],   // Dwarf
  "Compendium.arneyan.ancestries.Item.ChXzUEV5uEj1Q3th#The Clan Weapon": ["41gqyk"],   // Dwarf: The Clan Weapon
  "Compendium.arneyan.ancestries.Item.ChXzUEV5uEj1Q3th#Subtype: Dul Khagul": ["ihuq5w"],   // Dwarf: Subtype: Dul Khagul
  "Compendium.arneyan.ancestries.Item.0V3PZxgPYRhoZKrK": ["euz99d","gamxt6","1myj7ir","c4vicu"],   // Elf
  "Compendium.arneyan.ancestries.Item.0V3PZxgPYRhoZKrK#Trance": ["1rjt6et"],   // Elf: Trance
  "Compendium.arneyan.ancestries.Item.GncQZ7IeG92sBKW9": ["1fty433","shxc2t","1gwr6pd","1e6gk22","182kx8p"],   // Genasi
  "Compendium.arneyan.ancestries.Item.GncQZ7IeG92sBKW9#Caste: Fire": ["i6x2zb","v0x2g4","xhr62u"],   // Genasi: Caste: Fire
  "Compendium.arneyan.ancestries.Item.GncQZ7IeG92sBKW9#Caste: Earth": ["118bbln","1cnx7jk","1vdjfgh"],   // Genasi: Caste: Earth
  "Compendium.arneyan.ancestries.Item.GncQZ7IeG92sBKW9#Caste: Water": ["1xa0qax","14l3zhh","1qbsim6"],   // Genasi: Caste: Water
  "Compendium.arneyan.ancestries.Item.GncQZ7IeG92sBKW9#Caste: Air": ["z8qkv6","84jhz9","zgguk4"],   // Genasi: Caste: Air
  "Compendium.arneyan.ancestries.Item.6EcXJH1hl7Chebhv": ["1ml4ank","l56tkz","inm4z3","6zlb59"],   // Gnome
  "Compendium.arneyan.ancestries.Item.6EcXJH1hl7Chebhv#Subtype: Tariel Gnome": ["1vrsoar","jdn9nt"],   // Gnome: Subtype: Tariel Gnome
  "Compendium.arneyan.ancestries.Item.6EcXJH1hl7Chebhv#Subtype: Mournas Gnome": ["1yyfzbp","oxzi01"],   // Gnome: Subtype: Mournas Gnome
  "Compendium.arneyan.ancestries.Item.6EcXJH1hl7Chebhv#Subtype: Veradyna Gnome": ["1xe0qtu","1g1klec"],   // Gnome: Subtype: Veradyna Gnome
  "Compendium.arneyan.ancestries.Item.vzNzVYJRsNgCtMGN": ["1kzmw56","r7pv1r","vezgmx","3jw504","e6elbl"],   // Goliath
  "Compendium.arneyan.ancestries.Item.vzNzVYJRsNgCtMGN#Subtype: Jotunas Goliath": ["1uoh3dk","1di7r22"],   // Goliath: Subtype: Jotunas Goliath
  "Compendium.arneyan.ancestries.Item.vzNzVYJRsNgCtMGN#Subtype: Tribe Greater Goliath (Strongroar Lands)": ["u0q8oe","l7dbkg"],   // Goliath: Subtype: Tribe Greater Goliath (Strongroar Lands)
  "Compendium.arneyan.ancestries.Item.1u8tHJf03sojPQAl": ["8s9151","lynq6y","1v9zy7t","qywydj"],   // Half-Elf
  "Compendium.arneyan.ancestries.Item.1u8tHJf03sojPQAl#Flexible Rest": ["1k6cegf"],   // Half-Elf: Flexible Rest
  "Compendium.arneyan.ancestries.Item.1u8tHJf03sojPQAl#Advantage on social checks with both humans…": ["1wmgfmm"],   // Half-Elf: Advantage on social checks with both humans…
  "Compendium.arneyan.ancestries.Item.5fIRaLesUzrS5qrF": ["c185rh","1xmcox4","1uhmtc8","1gf5z1o","a27nu2","npofof"],   // Half-Orc
  "Compendium.arneyan.ancestries.Item.5fIRaLesUzrS5qrF#Onslaught": ["6bpitn","1cptci6","wq8ack"],   // Half-Orc: Onslaught
  "Compendium.arneyan.ancestries.Item.yUzVuriqqBmeInCn": ["1w0e476","1r902m6","1136thk"],   // Kobold
  "Compendium.arneyan.ancestries.Item.yUzVuriqqBmeInCn#Subtype: Deteron-born (currently bonded)": ["1g5dau3"],   // Kobold: Subtype: Deteron-born (currently bonded)
  "Compendium.arneyan.ancestries.Item.zNisi9VgUGbBth7H": ["rehvmo","1je8ys3","qavl27","gu7e4c","1sk7ab","a5kyln","1s8dyrk","gabtyh"],   // Lizardfolk
  "Compendium.arneyan.ancestries.Item.zNisi9VgUGbBth7H#Subtype: East Deteron": ["i7krx8"],   // Lizardfolk: Subtype: East Deteron
  "Compendium.arneyan.ancestries.Item.zNisi9VgUGbBth7H#Subtype: West Deteron": ["1q14len"],   // Lizardfolk: Subtype: West Deteron
  "Compendium.arneyan.ancestries.Item.zNisi9VgUGbBth7H#Subtype: Komodo Isle": ["1bifo0"],   // Lizardfolk: Subtype: Komodo Isle
  "Compendium.arneyan.ancestries.Item.zNisi9VgUGbBth7H#Subtype: Veradyna Marsh": ["68vohz","g5uj4w"],   // Lizardfolk: Subtype: Veradyna Marsh
  "Compendium.arneyan.ancestries.Item.EgSikDGm7KbLndot": ["1gtqtsi","1el3uo3","15txuui","f8nc8h","flkn93","u6b3us"],   // Minotaur
  "Compendium.arneyan.ancestries.Item.EgSikDGm7KbLndot#Subtype: Red Waste/Veradyna": ["ao6v9k","bfcuc4"],   // Minotaur: Subtype: Red Waste/Veradyna
  "Compendium.arneyan.ancestries.Item.EgSikDGm7KbLndot#Subtype: Tenor Hold": ["16c8xm0"],   // Minotaur: Subtype: Tenor Hold
  "Compendium.arneyan.ancestries.Item.EgSikDGm7KbLndot#Subtype: Opal": ["xgltwv","19l7ww2"],   // Minotaur: Subtype: Opal
  "Compendium.arneyan.ancestries.Item.mHBMnpKV78NL7K2s": ["1ekqvpy","1443oao","scip5s","1v3stp1"],   // Nu'Dravi (Drow)
  "Compendium.arneyan.ancestries.Item.mHBMnpKV78NL7K2s#Trance": ["6b51u3"],   // Nu'Dravi (Drow): Trance
  "Compendium.arneyan.ancestries.Item.ADRfCMftshwrDIvp": ["aa5npk","20l6ss","c6gvd0","1ng333j","dm4uvm","119vr2r","fm8rpx"],   // Shifter
  "Compendium.arneyan.ancestries.Item.ADRfCMftshwrDIvp#Lineage benefits apply only while shifted": ["17m3v7m"],   // Shifter: Lineage benefits apply only while shifted
  "Compendium.arneyan.ancestries.Item.ADRfCMftshwrDIvp#Lineage: Canidae-Longtooth": ["1xegisu","1hejdlg","pzds8q"],   // Shifter: Lineage: Canidae-Longtooth
  "Compendium.arneyan.ancestries.Item.ADRfCMftshwrDIvp#Lineage: Canidae-Wildhunt": ["z3bbtb","1vie4t8","4bn6ea"],   // Shifter: Lineage: Canidae-Wildhunt
  "Compendium.arneyan.ancestries.Item.ADRfCMftshwrDIvp#Lineage: Felidae-Swiftstride": ["wjmezb","1h5385d"],   // Shifter: Lineage: Felidae-Swiftstride
  "Compendium.arneyan.ancestries.Item.ADRfCMftshwrDIvp#Lineage: Ursidae-Beasthide": ["litkc9","1b03f5n","11yzic1"],   // Shifter: Lineage: Ursidae-Beasthide
  "Compendium.arneyan.ancestries.Item.ADRfCMftshwrDIvp#Lineage: Suidae-Gorebrute": ["3ovgup","o24hbb"],   // Shifter: Lineage: Suidae-Gorebrute
  "Compendium.arneyan.ancestries.Item.ADRfCMftshwrDIvp#Lineage: Ophidian": ["wgfklp","xw8qvc","1xahfgq"],   // Shifter: Lineage: Ophidian
  "Compendium.arneyan.class-features.Item.pFRC0RlDyaa53iuw": ["1qn277g"],   // Decipher
  "Compendium.arneyan.class-features.Item.KKH5Hheoh1BTX45P": ["og3tzw","sb0s10","16sxbi8"],   // Divine Counsel
  "Compendium.arneyan.class-features.Item.NKkPEhGogC4ASPcY": ["1ijzqbm","1w15d6l","hawhsv"],   // Name in Song
  "Compendium.arneyan.class-features.Item.XMKI8H0PNC22IaVn": ["bctrhl","124lsla"],   // Renown: Holding
  "Compendium.arneyan.class-features.Item.Fv7Nw5wrpEnFUOtX": ["1sdcgq4","b70zq7","t7e501","jhkb66","1smz3f0","1ykws7r","3rn0f8","tz5sei"],   // Spellcasting (Intelligence)
  "Compendium.arneyan.class-features.Item.MUhOVDyw0vSBoHtz": ["1xt888x"],   // Truthsense
  "Compendium.arneyan.classes.Item.k5AdvUhlxGsBIml0": ["uqs03m","184pvx9","1h9q1ir","1o1llhs","qd5xxs","uuuf8r","1un9hr4","1w7uqeb","1ksjnkw","v97az0","ga25ag","123uur","1bex2mw","1fod76y","lgv88o","1q3k9wc","175feek","1yh25p","af1a7r","8yqc03"],   // Artificer
  "Compendium.arneyan.classes.Item.5izh2zI2XVdApGhJ": ["w6l5pv","8u4u4v","meuqpl","588zjv","n9ned2","1oaoc8m","11ub9nw","17pi0hp","10wzq8u","1hw30qe","1ogzru7","12jtae1","asyruc","j1ztqh","dh4j0u","1gpfxe","3r16bg","18s95xi","9xt8xc","1ydk1yj","n9n32f","15sk5ix","1suxl0x","13dhdp3"],   // Bard
  "Compendium.arneyan.classes.Item.7wzdK2dF6NNhwtrS": ["1cacs10","1uksoyb","133apey","1p21aga","zpof3i","13egp1u","1dvmvug","zenzn","c8phy7","1drl4qv","upvozm","cswg5b","8xgo0s","o1k61n","1ebjbsj","12zrow8","gaauph","iwj30u","18m2ddo","17qclvh","1c0fhrf","ll96ww","d9acmf","1ta9apt","m5advh","1iqcwf7","1gqndtl","1wxpyjz","9f0apd","x9cjtx","1wb63v9","1slfbvn","bfg5me","19syjls"],   // Cleric (Battle Priest)
  "Compendium.arneyan.classes.Item.NfH0PsSW8VEZeBlX": ["16zsr5b","454csb","19rae2q","1ug6r1u","5n0zxy","5dqx22","dydea8","4e6wuj","1kygbnb","frpg73","1ap8b8a","ocasao","331kap","1u2khbu","1vx81ly","yj492d","1agak8e","11733w7","kx8uqx","qqjfug","rwu5dm","1ao6zrj","d781ne","xa3h95","v3q905","sksz17","ymmf9t","5nhvg7","1r9ew4p","370sjh","rqttod","m3s7tn","77gc3y","cwit7c"],   // Cleric
  "Compendium.arneyan.classes.Item.UTPKH2ZO8IwYqNuN": ["9o6v4c","wgyz1z","17nsji7","mw2ttg","2taazj","19300tx","v8ceb2","1xfpy32","1ccnf9l","d2nxs","nz7947","ol6x0v","1mkwf8v","1s01ycb"],   // Druid (Shapeshifter)
  "Compendium.arneyan.classes.Item.pDRhjXyLcGVzKJTW": ["1w5c42x","1o9po3q","11r61c","h9f80h","11kbqfo","7a5m35","16idn16","1bzcoio","icuqd5","1mfl8rs","1elob5m","1l4am09","hwwg8l","1t1zm4e","1fewog5","1l7r3s0","fsq5y2","e3j2d6","1htj2ua","1bcu7bo","7szvsz","hcrila","1dy70t1","7hm4vz","1pv2yw7"],   // Druid
  "Compendium.arneyan.classes.Item.WCBELFYLAR3DqRFL": ["geovwg","c8rrfd","if1zac","121imc","1nsnd4c","uz8nly","h9gtyn","1gf8fs7","vz7i1h","1b3spzh","15txwim","1t4r2py","148jma2","zzu09k","xgq2hu","1qihrs4","1em7obp","1tdt7l4","10ksnhy","txdnp0"],   // Gunslinger
  "Compendium.arneyan.classes.Item.W4FeznCPitoIVfUu": ["5fwh9l","126b88v","12l3zwr","18n8f1s","1h23lxu","1k3froa","18bcq5c","1r9c5c7","15op0ct","8ows7a","tuc84w","eq3hdf","s8kyp0","10fxuhv","19jnrh0","qedzgb","1w19n1g","e5q1d5","prs0h3","d3g6ri","14rvy3m","u1es9a","171brri","1sn3u44","1jq5h4w","juw7m5","1pibe8","otg2si","m2ixcq","h4ga5i","1xxkq58","vesci4","16hqre"],   // Paladin
  "Compendium.arneyan.classes.Item.LvKwCIHxnmqy9ycn": ["wz226","1vbru5y","1vqniy6","1ef2gl4","1lzysq8","18lwvko","14ag6tr","1p50eqe","1cnb4tf","1hr665p","1hmituw","gtd50c","1y4zl7e","1u20cem","kj0gfx","1we5kqs","1yxqw8m","1ksrsje","162vkn0","cu2zh","t3prst","1lt9qst","1bkcyqg","cit82f","1y173y6"],   // Spellblade
  "Compendium.arneyan.classes.Item.GQalR6FyUhFXrxaR": ["xhbb91","8z26gm","rvk9sy","1rqi5q5","vkr6li","1qxisj7","zyvm18","15jsefx","1p8igul","9jei24","9bz5hs","f5tyzn","1e7vwqk","fi06wq","56a9gp","v7nmg8","811gpa","rnvgnn","1uuijsm","19ce326","m47rjl","1m029hv","vcmzcb","s89s0z","8lneuc","vvr0oo","1v2u38i","45yjsm"],   // Witch
  "Compendium.arneyan.feats.Item.MMmIKkuJpQ8V5Ss6": ["ljewro","1qg1747"],   // Fated Survivor
  "Compendium.arneyan.feats.Item.5k2IVkz5Z8nV3cuF": ["jk2nel","13uz324"],   // Iron Constitution
  "Compendium.arneyan.feats.Item.5oQyDZyH8ZGdEct3": ["1scb9lr","1hyahx6","110v8ss","klwj9g","1orbxqt","ydsgw7","mwkjvq","1iu4ne8"],   // Power Attack
  "Compendium.arneyan.kits.Item.6I1hdJYStjf9OLbD": ["1dwjirb","1cu4jh7","mt3vow","u1mlis","hf4fp6","1v3jj4c","bw7svw","1mlexgm","1sk7wyy"],   // Court Mage (Wizard)
  "Compendium.arneyan.kits.Item.6I1hdJYStjf9OLbD#2": ["18ptnq1","1sukscv"],   // Court Mage (Wizard): At Your Word
  "Compendium.arneyan.kits.Item.5x3tWsbSELfsrgiq": ["sbx0jw","1m0bmjf","17gn96e","nq8nm7","8kap0r","1oloqt1","aspqu4","1fj2twa"],   // Deity: Abadar (Cleric)
  "Compendium.arneyan.kits.Item.5x3tWsbSELfsrgiq#0": ["q6hkm5","k3s11o","1eatrdr","1x08bso","9foyho","11ec9va","1bbtqgd"],   // Deity: Abadar (Cleric): Perk (Abadar)
  "Compendium.arneyan.kits.Item.v0oqDyruUCAoCI1c": ["1jp4jbj","1axxwlv","zwssvm","w3vb6r","1jjyuk7","1wiw02","10hrxpf"],   // Deity: Abadar (Paladin)
  "Compendium.arneyan.kits.Item.v0oqDyruUCAoCI1c#0": ["cbjs3b","1etfir8","1d3kfqf","fmw13f","ltvjic"],   // Deity: Abadar (Paladin): Perk (Abadar)
  "Compendium.arneyan.kits.Item.v0oqDyruUCAoCI1c#1": ["ee6wlw"],   // Deity: Abadar (Paladin): Order Power (The Holy Order of the Shield)
  "Compendium.arneyan.kits.Item.93m4n8il677Nd6kq": ["2jtef5","1n33fdz","k4zewu","cx7y5s","1uga312","x1602c","10qwu95","sssthu"],   // Deity: Akadi (Cleric)
  "Compendium.arneyan.kits.Item.93m4n8il677Nd6kq#1": ["if2d1t"],   // Deity: Akadi (Cleric): Domain Power (The Open Road)
  "Compendium.arneyan.kits.Item.pucZIVm5uAVw5XpC": ["165158j","1eqyvi","rwjbho","1vmxffu","1ypdjwk","1elm2ka","1n04ncf"],   // Deity: Annam (Cleric)
  "Compendium.arneyan.kits.Item.pucZIVm5uAVw5XpC#0": ["1f011ux","16e7jry","bbkog4","nna12m","tjrcuk","6dey6p"],   // Deity: Annam (Cleric): Perk (Annam)
  "Compendium.arneyan.kits.Item.MkY6uetHMLYcHmVq": ["g63m43","1huuvya","pbdcm2","1dk22zk","1nbuaoz","t4c5nn","8ami92"],   // Deity: Annam (Paladin)
  "Compendium.arneyan.kits.Item.MkY6uetHMLYcHmVq#0": ["p2vvr3","nhn88y","8s77go","1idib6t","17mr36w"],   // Deity: Annam (Paladin): Perk (Annam)
  "Compendium.arneyan.kits.Item.MkY6uetHMLYcHmVq#1": ["vgcqed"],   // Deity: Annam (Paladin): Order Power (The Holy Order of the Lantern)
  "Compendium.arneyan.kits.Item.TAikmbXVw83skTzs": ["10e0tjh","1du3nzy","198bz9l","1du0yzp","ztkkx3","1130jtc","1ttgbq3","1aadspd","1vfio09"],   // Deity: Asmodeus (Cleric)
  "Compendium.arneyan.kits.Item.TAikmbXVw83skTzs#0": ["1heidum","1l7eaog","1bdm5nb","v03f53","1db5eq1","63crte","p026jz","xakbxn"],   // Deity: Asmodeus (Cleric): Perk (Asmodeus)
  "Compendium.arneyan.kits.Item.Ju7JIx0MgXMnapCU": ["1q93zew","1fwou2e","1b41n9y","ohka1c","1theh9d","1etufbn","8a1r8","xqecz3","1pbvkh1","5hyuph"],   // Deity: Asmodeus (Paladin)
  "Compendium.arneyan.kits.Item.Ju7JIx0MgXMnapCU#0": ["9od6vu","1wk1y28","p16cpc","1j3e7sa","9w6yo4","1q8sjpl","6yi0gf","wmyqkr"],   // Deity: Asmodeus (Paladin): Perk (Asmodeus)
  "Compendium.arneyan.kits.Item.fsjbYfpXw285smCv": ["ych1cw","yvwk8p","8o581u","1i47wxs","7ef333","1ycjtzf"],   // Deity: Bahamut (Paladin)
  "Compendium.arneyan.kits.Item.fsjbYfpXw285smCv#1": ["ee6wlw"],   // Deity: Bahamut (Paladin): Order Power (The Holy Order of the Shield)
  "Compendium.arneyan.kits.Item.Zn3JMbsGjeyTzWV8": ["13idt6z","1ti4gd","1rlxtjn","scsvbw","sc4tt5","h1t1sv","4e2er0"],   // Deity: Bane (Cleric)
  "Compendium.arneyan.kits.Item.Zn3JMbsGjeyTzWV8#0": ["6e1dlb","15x6ncw","srnpb6","16r45z3","1oosdcg","19bnt56"],   // Deity: Bane (Cleric): Perk (Bane)
  "Compendium.arneyan.kits.Item.eQUqnY5qaqRJc3Qk": ["oh1dl6","1sk8izw","3hj7pz","82h5j6","1cf8efg","1dvjn4m","1rrx30n"],   // Deity: Bane (Paladin)
  "Compendium.arneyan.kits.Item.eQUqnY5qaqRJc3Qk#0": ["6e1dlb","ibmjkn","f4gjgy","p9158","4jd6ly"],   // Deity: Bane (Paladin): Perk (Bane)
  "Compendium.arneyan.kits.Item.8SAt6NCDwpJxVi7O": ["13fcfbw","o6d01r","1sb42cc","56cu37","1co5dmh","1rkmsv8"],   // Deity: Bhaal (Cleric)
  "Compendium.arneyan.kits.Item.8SAt6NCDwpJxVi7O#0": ["k04pnm","g5wk66","1s6kxkp","1wneibm","7fov3o"],   // Deity: Bhaal (Cleric): Perk (Bhaal)
  "Compendium.arneyan.kits.Item.sYzLPMll25M005YK": ["iaky6q","101731e","dg7k4e","kvsxy9","1qg6pzj","wgcyd2","1pw8e3x"],   // Deity: Bhaal (Paladin)
  "Compendium.arneyan.kits.Item.sYzLPMll25M005YK#0": ["k04pnm","1kt2k2r","175iqlu","1yao6k8","1kg6dtk"],   // Deity: Bhaal (Paladin): Perk (Bhaal)
  "Compendium.arneyan.kits.Item.Nex4UELjP2glRKa4": ["xtom9s","ya11ub","uxpnrc","ude1pe","1bl23ih","1ej4zhx","11gpe8u","4ran5n","11mgcuc"],   // Deity: Brigh (Cleric)
  "Compendium.arneyan.kits.Item.Nex4UELjP2glRKa4#0": ["bb26g5","1j17jro","8iihp3","1lmrpxl","1im3t86","s8k3yt","1u9orq8","1dbc237"],   // Deity: Brigh (Cleric): Perk (Brigh)
  "Compendium.arneyan.kits.Item.MCKRbFLyMiZux0Ki": ["18wppun","1vw1hsr","1oso1a3","8oyeia","7nigq0","1u06kyh","1ukfi02","70lxqv","wdt5s8"],   // Deity: Brigh (Paladin)
  "Compendium.arneyan.kits.Item.MCKRbFLyMiZux0Ki#0": ["bb26g5","14cakyc","ixe83g","1qp4g1e","jjaflt","1wk1gl0","depvov"],   // Deity: Brigh (Paladin): Perk (Brigh)
  "Compendium.arneyan.kits.Item.MCKRbFLyMiZux0Ki#1": ["vgcqed"],   // Deity: Brigh (Paladin): Order Power (The Holy Order of the Lantern)
  "Compendium.arneyan.kits.Item.thU8s3OOLqLzyreE": ["vje6s3","vmgc4c","vswz2x","1pq2zxe","24vhaj","sfq0o9","15n78f5"],   // Deity: Chauntea (The Earth's Bloom) (Cleric)
  "Compendium.arneyan.kits.Item.thU8s3OOLqLzyreE#0": ["1aptq4p","1inxshl","13lxe1a","e3xz3x","h7hva8","16ybnmu"],   // Deity: Chauntea (The Earth's Bloom) (Cleric): Perk (Chauntea)
  "Compendium.arneyan.kits.Item.r1BQaijAu1X5ZUcp": ["1nofwzu","zt4i1m","1fugor5","1k8aoa0","jwa046","1ej2c6d","1v74kug"],   // Deity: Chauntea (The Earth's Bloom) (Paladin)
  "Compendium.arneyan.kits.Item.r1BQaijAu1X5ZUcp#0": ["1aptq4p","eg3elz","1c16la","9tqapw","1veinyj"],   // Deity: Chauntea (The Earth's Bloom) (Paladin): Perk (Chauntea)
  "Compendium.arneyan.kits.Item.5wKp37y0Z8PmUXKU": ["qtjnpw","sckgfb","yq378h","1jxqwrn","13krd0a","1o1l6gg"],   // Deity: Corellon (Paladin)
  "Compendium.arneyan.kits.Item.5wKp37y0Z8PmUXKU#1": ["ee6wlw"],   // Deity: Corellon (Paladin): Order Power (The Holy Order of the Shield)
  "Compendium.arneyan.kits.Item.DuKSlAfl28Q9JeCZ": ["1r4szdk","1evpp82","x720q1","1wxth5g","20zei3","17kl6id","1izb1qm","d9jt0d","1i6zi9"],   // Deity: Daeric Khyrmin (The Phoenix Prince) (Cleric)
  "Compendium.arneyan.kits.Item.DuKSlAfl28Q9JeCZ#1": ["1dg50l6"],   // Deity: Daeric Khyrmin (The Phoenix Prince) (Cleric): Domain Power (The Sword)
  "Compendium.arneyan.kits.Item.mrjvqfwajxtCIQF4": ["pdmwi0","p0exmr","1jw7qtn","evtze2","1xekmml","ag3v9d","147s65e","71gea0"],   // Deity: Daeric Khyrmin (The Phoenix Prince) (Paladin)
  "Compendium.arneyan.kits.Item.mrjvqfwajxtCIQF4#0": ["e1bjy7","a03uiv","1jh16st","aghieq","h1t2ac","ih28f2"],   // Deity: Daeric Khyrmin (The Phoenix Prince) (Paladin): Perk (Daeric Khyrmin)
  "Compendium.arneyan.kits.Item.nieNxcvLISjlQuhW": ["1xxq57i","v2eqtz","w22vv3","f1vvzw","1j1ho8e","dmvt24","vevvvm"],   // Deity: Drake (Drakaenar) (Paladin)
  "Compendium.arneyan.kits.Item.nieNxcvLISjlQuhW#1": ["ee6wlw"],   // Deity: Drake (Drakaenar) (Paladin): Order Power (The Holy Order of the Shield)
  "Compendium.arneyan.kits.Item.xfKMGfy3vnGPSI8R": ["n6irv7","1jc80m9","1c8vmpo","g4bbfm","1gf4obk","1h31bl6","1vkg8pu"],   // Deity: Eilistraee (Aspect of Corellon) (Cleric)
  "Compendium.arneyan.kits.Item.xfKMGfy3vnGPSI8R#0": ["1op5rfv","1dpuyzy","1hdud5d","1vmtarz","eb7411"],   // Deity: Eilistraee (Aspect of Corellon) (Cleric): Perk (Eilistraee)
  "Compendium.arneyan.kits.Item.uR3ON2UXJRN5fIAv": ["1mhox9j","dkwlf7","uqcpp5","wvg5qh","1y6cap7","9rhawd","1i2s3pj","hvsofs"],   // Deity: Eilistraee (Aspect of Corellon) (Paladin)
  "Compendium.arneyan.kits.Item.uR3ON2UXJRN5fIAv#0": ["1op5rfv","182eq56","ji12y6","1yvsomc","7o4rrp"],   // Deity: Eilistraee (Aspect of Corellon) (Paladin): Perk (Eilistraee)
  "Compendium.arneyan.kits.Item.uR3ON2UXJRN5fIAv#1": ["wbsxdv"],   // Deity: Eilistraee (Aspect of Corellon) (Paladin): Order Power (The Holy Order of the Dawn)
  "Compendium.arneyan.kits.Item.WYiKfaEc0Bl8AOkw": ["wki3hx","t9y35","1qjw3ho"],   // Deity: Freya (Aspect of Sune) (Cleric)
  "Compendium.arneyan.kits.Item.WYiKfaEc0Bl8AOkw#0": ["zc7ohv","1l8omo3","1a1poly"],   // Deity: Freya (Aspect of Sune) (Cleric): Perk (Freya)
  "Compendium.arneyan.kits.Item.WYiKfaEc0Bl8AOkw#1": ["1dg50l6"],   // Deity: Freya (Aspect of Sune) (Cleric): Domain Power (The Sword)
  "Compendium.arneyan.kits.Item.qMapS8ZXfyRiK50Z": ["1gju2de","47rtk6","19bpejp"],   // Deity: Freya (Aspect of Sune) (Paladin)
  "Compendium.arneyan.kits.Item.qMapS8ZXfyRiK50Z#0": ["zc7ohv","1jkn3e4","l60gbd"],   // Deity: Freya (Aspect of Sune) (Paladin): Perk (Freya)
  "Compendium.arneyan.kits.Item.uYb9pzVrQ2X1wJQs": ["of2yz7","1f5lnio","sy39fb","17wmqnx","1gtxl2a"],   // Deity: Gruumsh (Cleric)
  "Compendium.arneyan.kits.Item.uYb9pzVrQ2X1wJQs#0": ["1gg9dfe","1n77xko","1n2rtbn","1cjzeqd"],   // Deity: Gruumsh (Cleric): Perk (Gruumsh)
  "Compendium.arneyan.kits.Item.j2vlIyX0RRyxW9Fs": ["1p1710o","16ki9sw","13o0dhz","1plwsb1","1disp3m"],   // Deity: Gruumsh (Paladin)
  "Compendium.arneyan.kits.Item.j2vlIyX0RRyxW9Fs#0": ["1gg9dfe","2bg0a0","1k0310m"],   // Deity: Gruumsh (Paladin): Perk (Gruumsh)
  "Compendium.arneyan.kits.Item.wUrWbAYaFKf4SPRZ": ["1atibyi","qn0070","gmveda","2nkaz2","l3zv60","yclui7","bwkxdp","cxxs7v"],   // Deity: Helm (The Vigilant End) (Paladin)
  "Compendium.arneyan.kits.Item.wUrWbAYaFKf4SPRZ#1": ["ee6wlw"],   // Deity: Helm (The Vigilant End) (Paladin): Order Power (The Holy Order of the Shield)
  "Compendium.arneyan.kits.Item.pxBMLAoiGMfgxUMg": ["112ha30","19j48ca","1s7leqw","18pkrz6","u2q4ri"],   // Deity: Ilmater (The Winter's Solace) (Cleric)
  "Compendium.arneyan.kits.Item.pxBMLAoiGMfgxUMg#0": ["1brxji8","bn7ie0","jhvbg6","nczewc"],   // Deity: Ilmater (The Winter's Solace) (Cleric): Perk (Ilmater)
  "Compendium.arneyan.kits.Item.AUrBO8Zubm2Sk41v": ["1uy4fjg","7wmr1n","1rxtoaq","hg5ktz","62iaw3","13mw4xd","sasmut","qsk9g5","7r1tzx"],   // Deity: Ilmater (The Winter's Solace) (Paladin)
  "Compendium.arneyan.kits.Item.AUrBO8Zubm2Sk41v#1": ["wbsxdv"],   // Deity: Ilmater (The Winter's Solace) (Paladin): Order Power (The Holy Order of the Dawn)
  "Compendium.arneyan.kits.Item.rEJiKxPq4ux8NNQh": ["1mmmqd6","1wlwchp","1mxl2","jojwb0","dlxkz2"],   // Deity: Istishia (Cleric)
  "Compendium.arneyan.kits.Item.rEJiKxPq4ux8NNQh#0": ["1ljxl9c","1m2rl0g","no1wa1","11b7uln"],   // Deity: Istishia (Cleric): Perk (Istishia)
  "Compendium.arneyan.kits.Item.rGkOgbMDAzkfSPiw": ["19dvh13","1hacky0","1isxg6d","440lpz","dlxkz2","1wlwchp"],   // Deity: Istishia (Paladin)
  "Compendium.arneyan.kits.Item.rGkOgbMDAzkfSPiw#0": ["yz6cre","lzwl27","57aw41","1m2rl0g"],   // Deity: Istishia (Paladin): Perk (Istishia)
  "Compendium.arneyan.kits.Item.6gjJu1Rcgk4MhDpu": ["10gff0n","15e8cvt"],   // Deity: Kord (The Brawler) (Cleric)
  "Compendium.arneyan.kits.Item.6gjJu1Rcgk4MhDpu#0": ["1knmp44","452cfp"],   // Deity: Kord (The Brawler) (Cleric): Perk (Kord)
  "Compendium.arneyan.kits.Item.6gjJu1Rcgk4MhDpu#1": ["1dg50l6"],   // Deity: Kord (The Brawler) (Cleric): Domain Power (The Sword)
  "Compendium.arneyan.kits.Item.YOdLHA6zN2WqlC4H": ["1mr1jo1","1fynffv"],   // Deity: Kord (The Brawler) (Paladin)
  "Compendium.arneyan.kits.Item.YOdLHA6zN2WqlC4H#0": ["1r8yqi7","1kinl4l"],   // Deity: Kord (The Brawler) (Paladin): Perk (Kord)
  "Compendium.arneyan.kits.Item.INSz4we6IGnmOM1p": ["13u8lfk","1t6d9yz","xiiqr4"],   // Deity: Labelas Enoreth (Aspect of Corellon) (Paladin)
  "Compendium.arneyan.kits.Item.INSz4we6IGnmOM1p#1": ["vgcqed"],   // Deity: Labelas Enoreth (Aspect of Corellon) (Paladin): Order Power (The Holy Order of the Lantern)
  "Compendium.arneyan.kits.Item.CGqib1vyBreeQY3w": ["1v2kkyt","fk8w4e","163uxiw"],   // Deity: Laduguer (Aspect of Moradin) (Cleric)
  "Compendium.arneyan.kits.Item.CGqib1vyBreeQY3w#0": ["1mnr8x9","z2vzpo","16ut6km"],   // Deity: Laduguer (Aspect of Moradin) (Cleric): Perk (Laduguer)
  "Compendium.arneyan.kits.Item.CGqib1vyBreeQY3w#1": ["1dg50l6"],   // Deity: Laduguer (Aspect of Moradin) (Cleric): Domain Power (The Sword)
  "Compendium.arneyan.kits.Item.9tP76uPUTS2uBtEB": ["osq5sy","fkl72s","oeagw6"],   // Deity: Laduguer (Aspect of Moradin) (Paladin)
  "Compendium.arneyan.kits.Item.9tP76uPUTS2uBtEB#0": ["odiyaz","eftqfo","h3p6ri"],   // Deity: Laduguer (Aspect of Moradin) (Paladin): Perk (Laduguer)
  "Compendium.arneyan.kits.Item.ODKX4BEqNpeeMXnp": ["reb0r8","1qz6p8i","bq9jsc","1y3rkj6","j4vdi4","16skmeq","1k7nm27"],   // Deity: Lathander (The Dawning Light) (Paladin)
  "Compendium.arneyan.kits.Item.ODKX4BEqNpeeMXnp#1": ["wbsxdv"],   // Deity: Lathander (The Dawning Light) (Paladin): Order Power (The Holy Order of the Dawn)
  "Compendium.arneyan.kits.Item.LWjcumm4xco272my": ["p55o35","mytqku","1b1qr31","19atuw7","1u4j89b","452ysi","1i2z78z"],   // Deity: Lliira (The Heart of Joy) (Cleric)
  "Compendium.arneyan.kits.Item.LWjcumm4xco272my#0": ["1tzcivp","jwe37p","ih8xwk","eejp3i","skmldm","1w5k22w"],   // Deity: Lliira (The Heart of Joy) (Cleric): Perk (Lliira)
  "Compendium.arneyan.kits.Item.LWjcumm4xco272my#1": ["if2d1t"],   // Deity: Lliira (The Heart of Joy) (Cleric): Domain Power (The Open Road)
  "Compendium.arneyan.kits.Item.TFun1wpBtWHg7n2K": ["1qg8tbb","9mhsep","1lsq0if","j0q71v","iumi4s","zyhf3u","7kjbij","h0c8qi"],   // Deity: Lliira (The Heart of Joy) (Paladin)
  "Compendium.arneyan.kits.Item.TFun1wpBtWHg7n2K#0": ["1tzcivp","1a5q7yo","8hqbac","ljzri1","1c6abwn","15f7iuf"],   // Deity: Lliira (The Heart of Joy) (Paladin): Perk (Lliira)
  "Compendium.arneyan.kits.Item.LZe32GWDTz2YJcy5": ["cvb6b5","1kuxqlp","1ib32ib","yu3kil","1dve653"],   // Deity: Lolth (Cleric)
  "Compendium.arneyan.kits.Item.LZe32GWDTz2YJcy5#0": ["zqun0g","mtaru3","1s09iaj","47hqrt"],   // Deity: Lolth (Cleric): Perk (Lolth)
  "Compendium.arneyan.kits.Item.YPVOgl3M1F2dlH7t": ["1tjszo","1j51y26","oe4wg1","4wsyv7","10b83ka"],   // Deity: Lolth (Paladin)
  "Compendium.arneyan.kits.Item.YPVOgl3M1F2dlH7t#0": ["zqun0g","1od4k96","17tyr8c"],   // Deity: Lolth (Paladin): Perk (Lolth)
  "Compendium.arneyan.kits.Item.SIFJT8wqiMDoQv8K": ["1s5eocc","b0fpax","f4ewnb","10mvw6m","1ivwn91","wa6wkn","1olefq5"],   // Deity: Maglubiyet (Cleric)
  "Compendium.arneyan.kits.Item.SIFJT8wqiMDoQv8K#0": ["1bef3yj","5ka20x","51he73","1f1du0q","1bv18fl","13r95hv"],   // Deity: Maglubiyet (Cleric): Perk (Maglubiyet)
  "Compendium.arneyan.kits.Item.vpYnlGAK64h60WUJ": ["10487w5","tbwgsr","94by2u","1igxc98","jo7m2","7acm44","voqn22"],   // Deity: Maglubiyet (Paladin)
  "Compendium.arneyan.kits.Item.vpYnlGAK64h60WUJ#0": ["1xiaove","1y24y3j","16v6ezu","bift9o","l0a8a2"],   // Deity: Maglubiyet (Paladin): Perk (Maglubiyet)
  "Compendium.arneyan.kits.Item.HWdfJ8UCcy4GVTnD": ["1dex29x","h7seyq","1kjds5a","hmgga6","vfqi1c","1tr1oh0"],   // Deity: Mask (Cleric)
  "Compendium.arneyan.kits.Item.HWdfJ8UCcy4GVTnD#0": ["in43tc","1bioze2","bt4000","1sb2p38","pw8m2e"],   // Deity: Mask (Cleric): Perk (Mask)
  "Compendium.arneyan.kits.Item.HWdfJ8UCcy4GVTnD#1": ["if2d1t"],   // Deity: Mask (Cleric): Domain Power (The Open Road)
  "Compendium.arneyan.kits.Item.Q7gNxy1ywBCdxtgL": ["19f6igp","1hqrbeh","x2kzzr","qehb5h","2crm7r","u033tl"],   // Deity: Mask (Paladin)
  "Compendium.arneyan.kits.Item.Q7gNxy1ywBCdxtgL#0": ["in43tc","9gfb09","18dchwx","m4ufs3"],   // Deity: Mask (Paladin): Perk (Mask)
  "Compendium.arneyan.kits.Item.az88qYhw1BKtYvKG": ["jky9gg","3mpncn","1j5ubfh","dnsc6r","18xqa59","ftbnql"],   // Deity: Moradin (Cleric)
  "Compendium.arneyan.kits.Item.az88qYhw1BKtYvKG#0": ["dqq6dr","8ikiql","1bub3pn","8jknk1","e6tw3v"],   // Deity: Moradin (Cleric): Perk (Moradin)
  "Compendium.arneyan.kits.Item.az88qYhw1BKtYvKG#1": ["1dg50l6"],   // Deity: Moradin (Cleric): Domain Power (The Sword)
  "Compendium.arneyan.kits.Item.qzrGc281RDjZkcCx": ["keif0n","zk3bip","1knav53","d8i16z","1bly1nt","1nnro13","4vfuhl"],   // Deity: Moradin (Paladin)
  "Compendium.arneyan.kits.Item.qzrGc281RDjZkcCx#0": ["mkv1rl","1llkydj","y69o3x","1jmb56r","1i4q2wv"],   // Deity: Moradin (Paladin): Perk (Moradin)
  "Compendium.arneyan.kits.Item.NbV7xjt00OHbk2wn": ["1mkxod0","1f34eg8","1hi5e4x","68yj0s","eo1s6y","1u823e2","m4e3av"],   // Deity: Myrkul (Cleric)
  "Compendium.arneyan.kits.Item.NbV7xjt00OHbk2wn#0": ["iwtt3g","1egqcib","z93ynk","mduusv","1dlrrh","1wj5r5x"],   // Deity: Myrkul (Cleric): Perk (Myrkul)
  "Compendium.arneyan.kits.Item.eXnwrkDsTYNjO6WQ": ["pcyedi","19fqrl","qcnui4","7leyte","nztb44","b0p2ja","19x16gm","18l15uk","1cyn3hx"],   // Deity: Mystra (The Woven Turn) (Cleric)
  "Compendium.arneyan.kits.Item.eXnwrkDsTYNjO6WQ#0": ["efjlr8","15yxdu3","13mk5rw","wqpj22","idpook","lijvkq","5fr4bw","17kkv0n"],   // Deity: Mystra (The Woven Turn) (Cleric): Perk (Mystra)
  "Compendium.arneyan.kits.Item.NkWIjalCtasB26kT": ["sbeebc","16wwbsh","105kks7","hsuh5f","n9sde7","1b2xzxt","1805efn","1og4y7h"],   // Deity: Mystra (The Woven Turn) (Paladin)
  "Compendium.arneyan.kits.Item.NkWIjalCtasB26kT#0": ["efjlr8","e35wwf","1dict5l","9geb3h","ix4z47","1qb45wn"],   // Deity: Mystra (The Woven Turn) (Paladin): Perk (Mystra)
  "Compendium.arneyan.kits.Item.NkWIjalCtasB26kT#1": ["vgcqed"],   // Deity: Mystra (The Woven Turn) (Paladin): Order Power (The Holy Order of the Lantern)
  "Compendium.arneyan.kits.Item.dV9St4evB2XsHgoO": ["fh283a","1fm0x9t","pe86dl","1dtnx4k","dmy2kk","1apqugm","ehund5","l9bn4l"],   // Deity: Nocticula (Paladin)
  "Compendium.arneyan.kits.Item.dV9St4evB2XsHgoO#1": ["wbsxdv"],   // Deity: Nocticula (Paladin): Order Power (The Holy Order of the Dawn)
  "Compendium.arneyan.kits.Item.PRKFYuD2xeOjgqqL": ["134nosj","1y31526"],   // Deity: Olidammara (The Laughing Rogue) (Cleric)
  "Compendium.arneyan.kits.Item.PRKFYuD2xeOjgqqL#0": ["1vfio8t","84cinr"],   // Deity: Olidammara (The Laughing Rogue) (Cleric): Perk (Olidammara)
  "Compendium.arneyan.kits.Item.PRKFYuD2xeOjgqqL#1": ["if2d1t"],   // Deity: Olidammara (The Laughing Rogue) (Cleric): Domain Power (The Open Road)
  "Compendium.arneyan.kits.Item.lO78bkxziUCVkoVW": ["128kf2y","1dqarp"],   // Deity: Olidammara (The Laughing Rogue) (Paladin)
  "Compendium.arneyan.kits.Item.lO78bkxziUCVkoVW#0": ["11spxlh","1y3y4gl"],   // Deity: Olidammara (The Laughing Rogue) (Paladin): Perk (Olidammara)
  "Compendium.arneyan.kits.Item.Zi5kBGoBwuDPRGWq": ["1n76l53","1rg04oj","srtagg","zulc4d","1ehfvoh","1e8g2fr","yppd2"],   // Deity: Shar (Cleric)
  "Compendium.arneyan.kits.Item.Zi5kBGoBwuDPRGWq#0": ["s9fjkf","1k499w","12qgxmh","1lhedaq","1urag06","67mc1o"],   // Deity: Shar (Cleric): Perk (Shar)
  "Compendium.arneyan.kits.Item.LOETtVhyOe8B9nJu": ["kllckr","r7467p","863ect","12zcj1v","cjwhsh","udlbtk"],   // Deity: Shar (Paladin)
  "Compendium.arneyan.kits.Item.LOETtVhyOe8B9nJu#0": ["s9fjkf","jnf6ca","1u2it2s","oxigu1"],   // Deity: Shar (Paladin): Perk (Shar)
  "Compendium.arneyan.kits.Item.hsCXSaF0zswRaEBL": ["1nbpgdd","6xcnng","qljkiv","1o8wvch","yvyfqg","nosh7j"],   // Deity: Shune the Vile (Cleric)
  "Compendium.arneyan.kits.Item.hsCXSaF0zswRaEBL#0": ["1mk5qor","1dg2tgv","1wjuly","r818ds","1x7rg1b"],   // Deity: Shune the Vile (Cleric): Perk (Shune the Vile)
  "Compendium.arneyan.kits.Item.A4pxUpX2mJVk0SAw": ["zggq5w","ns67pe","jhqo4l","1mpmv7","c15ayk","5ibo6g","1ckf9d3"],   // Deity: Shune the Vile (Paladin)
  "Compendium.arneyan.kits.Item.A4pxUpX2mJVk0SAw#0": ["hn2x8n","xpj31x","xijhhj","65k6ko","7wgycy"],   // Deity: Shune the Vile (Paladin): Perk (Shune the Vile)
  "Compendium.arneyan.kits.Item.7uQ8ltEtVMs0g4Ba": ["1f6kyt2","15mex4e","v4pmfc","5vwdim","1vdiygv","1l7265m","1j2hsf1"],   // Deity: Silvanus (Cleric)
  "Compendium.arneyan.kits.Item.7uQ8ltEtVMs0g4Ba#0": ["1g2veqi","o29x45","j3w5ch","c56by3","1g4hnmv","f3mb24"],   // Deity: Silvanus (Cleric): Perk (Silvanus)
  "Compendium.arneyan.kits.Item.6RThlHM9wmq61Q5z": ["hwi96l","cinz7b","1q01wkp","1nlvojn","2l2vis","z1iiih","1q3si38"],   // Deity: Silvanus (Paladin)
  "Compendium.arneyan.kits.Item.6RThlHM9wmq61Q5z#0": ["q5u83p","1xt9bi6","1e11l60","1hyr25o","gpzj4l"],   // Deity: Silvanus (Paladin): Perk (Silvanus)
  "Compendium.arneyan.kits.Item.OJBrlsNlHVA2CrMl": ["dnirlj","r6dc15","nfomoh","1oocb87","1e6hcze"],   // Deity: Sune (The Full Bloom) (Cleric)
  "Compendium.arneyan.kits.Item.OJBrlsNlHVA2CrMl#0": ["ivi0vv","1wzw67g","u3o800","pevx9q"],   // Deity: Sune (The Full Bloom) (Cleric): Perk (Sune)
  "Compendium.arneyan.kits.Item.OJBrlsNlHVA2CrMl#1": ["if2d1t"],   // Deity: Sune (The Full Bloom) (Cleric): Domain Power (The Open Road)
  "Compendium.arneyan.kits.Item.fiHWktsMEo1dzYY5": ["ah94tu","1xhytld","1jbtxxw","1865w5x","1ojos87","1uxrhmt","83uxcu"],   // Deity: Sune (The Full Bloom) (Paladin)
  "Compendium.arneyan.kits.Item.fiHWktsMEo1dzYY5#0": ["ivi0vv","u07oao","1a70etv","17py9o9","hqwuo9"],   // Deity: Sune (The Full Bloom) (Paladin): Perk (Sune)
  "Compendium.arneyan.kits.Item.JaksV12FoxGLfh2j": ["egxdcn","1ai7tt4","sujsl3","1q9n9z2","18ge3c4","a16qlk"],   // Deity: Tharizdun (The Chained God) (Cleric)
  "Compendium.arneyan.kits.Item.JaksV12FoxGLfh2j#0": ["1xon82i","xby4im","63mrix","1npow8c","1wmvhcq"],   // Deity: Tharizdun (The Chained God) (Cleric): Perk (Tharizdun)
  "Compendium.arneyan.kits.Item.7Vd2CCkCQlBvpgY9": ["1b06c48","w17drz","qovlev","1iihfkq","16aos5k","3e1mme","1o7jfa"],   // Deity: Tharizdun (The Chained God) (Paladin)
  "Compendium.arneyan.kits.Item.7Vd2CCkCQlBvpgY9#0": ["1xon82i","o4tj2p","1wxou6h","1wtkwmz","39irf8"],   // Deity: Tharizdun (The Chained God) (Paladin): Perk (Tharizdun)
  "Compendium.arneyan.kits.Item.XUiByAKIE5aXn0aM": ["gqekzd","pq88jy","5wyqnl","15453p8","n5kz19"],   // Deity: Tiamat (Paladin)
  "Compendium.arneyan.kits.Item.XUiByAKIE5aXn0aM#0": ["1bm72ci","173dxcl","1wpbu0"],   // Deity: Tiamat (Paladin): Perk (Tiamat)
  "Compendium.arneyan.kits.Item.gqQYABIeajOhiXSf": ["1d58cna","hvxyg4","1f3aoc4","p185pg","1dpdep6","7lm3gz","12uf0wx","101uumn"],   // Deity: Torm (The Enduring Duty) (Paladin)
  "Compendium.arneyan.kits.Item.gqQYABIeajOhiXSf#0": ["p68pjw","sm7vje","1sf0p5q","4c9qn4","1sfl1iz","19jr4wh"],   // Deity: Torm (The Enduring Duty) (Paladin): Perk (Torm)
  "Compendium.arneyan.kits.Item.gqQYABIeajOhiXSf#1": ["ee6wlw"],   // Deity: Torm (The Enduring Duty) (Paladin): Order Power (The Holy Order of the Shield)
  "Compendium.arneyan.kits.Item.7pypyuEjMIJ8uiHR": ["1k23rkn","16c4uaw"],   // Deity: Trithereon (The Liberator) (Cleric)
  "Compendium.arneyan.kits.Item.7pypyuEjMIJ8uiHR#1": ["if2d1t"],   // Deity: Trithereon (The Liberator) (Cleric): Domain Power (The Open Road)
  "Compendium.arneyan.kits.Item.ww473RWPcUdEG6ky": ["ecv8md","nif3ex","142ldf1","l1s4gz","1v7zbyx","lch05f"],   // Deity: Tymora (The Fortunate Harvest) (Cleric)
  "Compendium.arneyan.kits.Item.ww473RWPcUdEG6ky#0": ["197y5cu","jwkksz","qbuxbj","17adesd","16ozi8z"],   // Deity: Tymora (The Fortunate Harvest) (Cleric): Perk (Tymora)
  "Compendium.arneyan.kits.Item.ww473RWPcUdEG6ky#1": ["if2d1t"],   // Deity: Tymora (The Fortunate Harvest) (Cleric): Domain Power (The Open Road)
  "Compendium.arneyan.kits.Item.yt7c9uA4taSn0Y6Z": ["8q5djn","v7fffv","5rq47b","t4n75","n8xp1d","1g6mg7b"],   // Deity: Tymora (The Fortunate Harvest) (Paladin)
  "Compendium.arneyan.kits.Item.yt7c9uA4taSn0Y6Z#0": ["1si6402","4r99jz","1aloqad","1wylzun"],   // Deity: Tymora (The Fortunate Harvest) (Paladin): Perk (Tymora)
  "Compendium.arneyan.kits.Item.6B8L4DRLUlOOImkV": ["1liv2th","f7xaa4","1vydal3","1m6l5v8","1mg7f8y","cogb2s","tgs6rx","1fhm697"],   // Deity: Tyr (The Winter's Justice) (Cleric)
  "Compendium.arneyan.kits.Item.6B8L4DRLUlOOImkV#0": ["1efwdio","oztcib","4ow1pq","1mn5l6j","8rbga1","1u4onyz","24h264"],   // Deity: Tyr (The Winter's Justice) (Cleric): Perk (Tyr)
  "Compendium.arneyan.kits.Item.CdHYrQi2rdYN85qI": ["mj79bp","c8sxtk","18fio60","1ngq92x","1avzgq3","1tt76nm","s68n2c","1bsteap","1x3fnif"],   // Deity: Tyr (The Winter's Justice) (Paladin)
  "Compendium.arneyan.kits.Item.CdHYrQi2rdYN85qI#0": ["1efwdio","ituyvz","192qe67","1ie63qg","l3qbmb","7re8ax","1osik22"],   // Deity: Tyr (The Winter's Justice) (Paladin): Perk (Tyr)
  "Compendium.arneyan.kits.Item.CdHYrQi2rdYN85qI#1": ["ee6wlw"],   // Deity: Tyr (The Winter's Justice) (Paladin): Order Power (The Holy Order of the Shield)
  "Compendium.arneyan.kits.Item.33qryFoDY3USdiiY": ["bx0kzg","1sxy6v9","1qtv0r7","1bbxq2g","a5ndee","11k943a","1mp5c79"],   // Deity: Umberlee (Cleric)
  "Compendium.arneyan.kits.Item.33qryFoDY3USdiiY#0": ["1ya3rrx","inxfj9","t3qydj","2sc79s","9mfymm","1kdoomu","4bjqtg"],   // Deity: Umberlee (Cleric): Perk (Umberlee)
  "Compendium.arneyan.kits.Item.pvdOxrDJsS7nQD0G": ["xnf2ar","2unecg","1i9wp0x","1c67zbc","joriny","11uqled","lgtn9x"],   // Deity: Umberlee (Paladin)
  "Compendium.arneyan.kits.Item.pvdOxrDJsS7nQD0G#0": ["1ya3rrx","1vp8mf8","6pxc7h","1lrilyn","krwmex"],   // Deity: Umberlee (Paladin): Perk (Umberlee)
  "Compendium.arneyan.kits.Item.P57c91wfZjwiqr7d": ["1ay86jm","2b2vmz","a6d7u9"],   // Deity: Yondalla (Aspect of Chauntea) (Cleric)
  "Compendium.arneyan.kits.Item.P57c91wfZjwiqr7d#0": ["7jvf1w","aeaqza","e594ua"],   // Deity: Yondalla (Aspect of Chauntea) (Cleric): Perk (Yondalla)
  "Compendium.arneyan.kits.Item.nv8LjwyrjD5SbO12": ["1lc371a","xlwtnz","1yb2vop"],   // Deity: Yondalla (Aspect of Chauntea) (Paladin)
  "Compendium.arneyan.kits.Item.nv8LjwyrjD5SbO12#0": ["7jvf1w","5kyoy4","gh2vyk"],   // Deity: Yondalla (Aspect of Chauntea) (Paladin): Perk (Yondalla)
  "Compendium.arneyan.kits.Item.nv8LjwyrjD5SbO12#1": ["ee6wlw"],   // Deity: Yondalla (Aspect of Chauntea) (Paladin): Order Power (The Holy Order of the Shield)
  "Compendium.arneyan.kits.Item.HwCyJrrbMRhMyWQL": ["1dv4hy3","4wyapf","16etiyg","13bldfq","k252tw","1jefasm"],   // Deity: Zindel of Mournas (Son of the Watcher) (Cleric)
  "Compendium.arneyan.kits.Item.HwCyJrrbMRhMyWQL#1": ["if2d1t"],   // Deity: Zindel of Mournas (Son of the Watcher) (Cleric): Domain Power (The Open Road)
  "Compendium.arneyan.kits.Item.iFgtDPihXQ8YCTAV": ["16gvr77","1anrurw","3vhubq","1j9g497","1lgejlb","lhsi8t","l7j7hi","1x4gdkj","1brn2kl"],   // Hedge Wizard (Wizard)
  "Compendium.arneyan.kits.Item.iFgtDPihXQ8YCTAV#0": ["1qp3khc","1yp1auk","27lfih","1m9t8d6","ywepaa"],   // Hedge Wizard (Wizard): Reshapes
  "Compendium.arneyan.kits.Item.iFgtDPihXQ8YCTAV#1": ["g7nslc","27lfih","1cf4pix","1oag8fj"],   // Hedge Wizard (Wizard): Home-Made Spell
  "Compendium.arneyan.kits.Item.DyMbjcXfALwSsJJ6": ["b1vi62","lwsbb7","25f2rl","1i6pn01","1upngxw","1sve589","ut4mld","1doyuu","1a5fn2z","1r5prq8"],   // Infuser (Artificer)
  "Compendium.arneyan.kits.Item.DyMbjcXfALwSsJJ6#3": ["om9z7l","x4ym6l","7nznfa","4fggna"],   // Infuser (Artificer): Reflexive Infusion
  "Compendium.arneyan.kits.Item.ipGsmIrKI3zd2kwU": ["1av06ws","w0n2vp","16qaf56","u4bj3b"],   // Pale Master (Necromancer)
  "Compendium.arneyan.kits.Item.ipGsmIrKI3zd2kwU#2": ["1kfh9mm","7109nx","12u2hjr","7p3go5"],   // Pale Master (Necromancer): Undying Constitution
  "Compendium.arneyan.kits.Item.gVuTPk2exlMMJDzM": ["1exxtvt","18rxuf4","19qso8q","1rhd657","15f7wlw","h7uar2","1lm84hf","71ie43","1eo966r","1sicky8"],   // Path: Hedge Knight (Knight)
  "Compendium.arneyan.kits.Item.gVuTPk2exlMMJDzM#1": ["1q0c44u","v0090x","10qwc6m","172xjs4","11a7sgc"],   // Path: Hedge Knight (Knight): Steadfast Courage
  "Compendium.arneyan.kits.Item.boXz0WtQyAGOxLff": ["1fxtmqj","1c6gzg2","vdm1f6","1ouypd6","1wc0c0l","1466r1i","9im3l9","mjmwnn"],   // Patron: Baba Yaga (Witch)
  "Compendium.arneyan.kits.Item.boXz0WtQyAGOxLff#1": ["1uajggm","91yo60","17mg0u0","1fuzjxx"],   // Patron: Baba Yaga (Witch): Patron Curse
  "Compendium.arneyan.kits.Item.ik1KqwnCA9SxjaBb": ["1c2bwa","1b7pu06","1q3p1gm","jcs6d1","pc285c","cjdc0z"],   // Patron: Grigsdotter Ironjaw (Annis Hag) (Witch)
  "Compendium.arneyan.kits.Item.ik1KqwnCA9SxjaBb#1": ["r32lju","fxqnbj","15fw82u"],   // Patron: Grigsdotter Ironjaw (Annis Hag) (Witch): Patron Curse
  "Compendium.arneyan.kits.Item.jhmVqBNE1mKpVm71": ["11tb8fn","rf5jlv","1ijn5dv","13gle06","108c24c","1fz9i6v","bn09xw"],   // Patron: Old Mossmaw of the Nalwood Deep (Green Hag) (Witch)
  "Compendium.arneyan.kits.Item.jhmVqBNE1mKpVm71#1": ["7cdyhi","11wromx","mf0pqx","1a422s3"],   // Patron: Old Mossmaw of the Nalwood Deep (Green Hag) (Witch): Patron Curse
  "Compendium.arneyan.kits.Item.gFHKnC3QeC92YvN8": ["nilf0w","18f0e31","kv4vjp","c2f9a9","1c5zzie"],   // Patron: The Hollow Bride (Witch)
  "Compendium.arneyan.kits.Item.gFHKnC3QeC92YvN8#1": ["ey9xnt","15tgj8o","1pjgdei"],   // Patron: The Hollow Bride (Witch): Patron Curse
  "Compendium.arneyan.kits.Item.DSErQfoxmUaX3TLC": ["z9xo91","10s077n","1674wn7","rr35cx","h5n3p8","12to46"],   // Patron: Vashtira, the Widow of Dreams (Night Hag) (Witch)
  "Compendium.arneyan.kits.Item.DSErQfoxmUaX3TLC#1": ["1d24p5i","1s85z3q","9gy8qx"],   // Patron: Vashtira, the Widow of Dreams (Night Hag) (Witch): Patron Curse
  "Compendium.arneyan.kits.Item.GARmKRgAYwPXPANC": ["1l136iy","1su4o02","1nh0v50","13oskbe","4bj66j","zixhf6","19m7a46"],   // Shanty-Master (Bard)
  "Compendium.arneyan.kits.Item.Rb1ZvMykda14c3cX": ["tm96l0","1tda5m9","1grp1pj","ruecbe","1vskf8e"],   // Survivor (Monk)
  "Compendium.arneyan.kits.Item.Rb1ZvMykda14c3cX#1": ["1ige0dl"],   // Survivor (Monk): Hard to Kill
  "Compendium.arneyan.kits.Item.gCASxDJKrZ51Vn5l": ["ahpas7","1m3jhsm","1tbfgjr","11tgl1b","ebnw3o","1sl324x"],   // Tower Scholar (Wizard)
  "Compendium.arneyan.kits.Item.gCASxDJKrZ51Vn5l#2": ["140bcyc","1w8vwgy"],   // Tower Scholar (Wizard): Tower Theory
  "Compendium.arneyan.kits.Item.pABZPl5YBwZFN2ju": ["4yvg87","90ge39","1jmdgop","1nfml0h","1w9x9zd","26qydb"],   // Tree-Speaker (Druid)
  "Compendium.arneyan.kits.Item.pABZPl5YBwZFN2ju#1": ["qd8bwr","14ovp7n","1yxvtnl","1ckupfz","1p5dmbc"],   // Tree-Speaker (Druid): Voice of the Grove
  "Compendium.arneyan.kits.Item.by2i0r0U9tTKFIV9": ["ha5drn","jcgiad","1euduef","9eysts","wrgpie"],   // Wandering Blade (Assassin)
  "Compendium.arneyan.kits.Item.by2i0r0U9tTKFIV9#1": ["abrnfh","8folgq"],   // Wandering Blade (Assassin): Passing Strike
  "Compendium.arneyan.spells.Item.vP1ZX7tWhDbRaZzW": ["k6f7ih"],   // Prepared Ground
  "Compendium.arneyan.spells.Item.IrBMMfzHlA7kNQuC": ["1xpmv6j"],   // Siege Sigil
  "Compendium.arneyan.spells.Item.BZQJ5JsRnxpP3mcd": ["dqpg8p","1bkkkzw"],   // Vile Blight
  "Compendium.arneyan.spells.Item.w3uca966NBRK4xJ9": ["1vxpj1q"],   // Ward of the Last Word
  "Compendium.arneyan.kits.Item.kjEvwimGckgG8Ltx": ["1jl28cp","1czjsmh","1qry84i","1j31glb","atjkph","n43kfd","1fvnns5","6dsty7"],   // Deity: Selûne (The Moonlit Veils) (Cleric)
  "Compendium.arneyan.kits.Item.kjEvwimGckgG8Ltx#0": ["uia7p9","o321fp","lmsr6e","itlvfn","a8ysch","asrve1","11kr7dj"],   // Deity: Selûne (The Moonlit Veils) (Cleric): Perk (Selûne)
  "Compendium.arneyan.kits.Item.JiMBucFANHxAOVg1": ["q9k3z4","1gainjd","iv2ehi","ojdv0j","15c94et","1ogdhjf","zw4ykz","m9ly9l"],   // Deity: Selûne (The Moonlit Veils) (Paladin)
  "Compendium.arneyan.kits.Item.JiMBucFANHxAOVg1#0": ["uia7p9","1t6i765","1sf6fte","13j6684","1bnu0t3","nx900h"],   // Deity: Selûne (The Moonlit Veils) (Paladin): Perk (Selûne)
  "Compendium.arneyan.kits.Item.JiMBucFANHxAOVg1#1": ["wbsxdv"],   // Deity: Selûne (The Moonlit Veils) (Paladin): Order Power (The Holy Order of the Dawn)
  "Compendium.arneyan.class-features.Item.I49NlzD8ifd82tqh": ["1fad56r","11hhftb","gyuplb","r7t2nm","2nm8pw","h2r3st","go8guu"],   // Manoeuvre Mastery
  "Compendium.arneyan.classes.Item.YaDsez2mWHHDRSpv": ["jmux5t","ko1cu3","ii2icy","1o53e7u","1l91r7e","1eyj5wb","wlci94","o2dbgl","40ol2p","1xeryle","1s8xol5","r9ah2m","pklxaz","hmsz94","1y0tdqt","1g1gb6f","1op2t7z"],   // Fighter
  "Compendium.arneyan.kits.Item.6I1hdJYStjf9OLbD#0": ["ccihdq","zgqr3v","13qutzc","1ms91qw"],   // Court Mage (Wizard): Reshapes
  "Compendium.arneyan.kits.Item.6I1hdJYStjf9OLbD#1": ["13qutzc","18ptnq1","1woamnf","1oiy4nf"],   // Court Mage (Wizard): Household
  "Compendium.arneyan.kits.Item.6I1hdJYStjf9OLbD#3": ["a4l9z1","13r2xu8"],   // Court Mage (Wizard): Practised at Court
};
export const OLD_SLOTS = {
  "Compendium.arneyan.classes.Item.8Le8ihRVsACE6YpP": ["bqrw39"],   // Sorcerer
  "Compendium.arneyan.classes.Item.7wzdK2dF6NNhwtrS": ["19rt17g"],   // Cleric_Battle_Priest_
  "Compendium.arneyan.classes.Item.NfH0PsSW8VEZeBlX": ["1grfdf8"],   // Cleric
  "Compendium.arneyan.classes.Item.UTPKH2ZO8IwYqNuN": ["1fktybn"],   // Druid_Shapeshifter_
  "Compendium.arneyan.classes.Item.pDRhjXyLcGVzKJTW": ["1grfdf8"],   // Druid
};
