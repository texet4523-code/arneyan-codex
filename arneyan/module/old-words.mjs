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
  "Compendium.arneyan.classes.Item.tC62gCJQupQ4nV9D": ["1ok8pf6","4imxn2","j5aoch","1holphw","3nxpe9","ul2gnw","1d2bi82","x5uifw","24baud","k6vn8m","1m52hxm","3o46z","1oxi7k8","186g6yl","13apvyg","1nj64v1","byxmfl","qaj8di","6z2rj5","9ayhaa","dde8c8","1odhtf2","1ar5pl8","1sbk1az","1sxchtt","1fcvgyo","17l6hbr","1chh7d3","tgkyrk","nnu9mn"],   // Necromancer
  "Compendium.arneyan.classes.Item.8Le8ihRVsACE6YpP": ["19eewph","y805ve","11x8dn2","7fwfd","6vroyf","15kbhwa","1j67c0g","ul3gto","tsy0kx","l7ilhb","m5i9g2","1vc4ihr","1m6oq7w","1r4py7q","16i50xd","6w9va2","1qz99qf","gs29jh","mijvex","92urxk","420uz1","yk91lh","7kaub8","10tbnbm","8dacmt","7eptxz","aoe26t","1f18kwp"],   // Sorcerer
  "Compendium.arneyan.classes.Item.aybbZ1YTK5kL9LDw": ["1axyn5r","8agoez","v6ddpq","1ufdizy","nv94en","1ipp4qd","kc4zs1","11659jh","1dl5dlc","kq2j5j","klpysb","8xbopk","o1vnmk","1gvp7c3","9iyyla","gfc4d1","ldg5bi","1nmkhqq","y2vfzb","k4tbk1","1ym64d1","zec6jt","x4h2m9","18zci9y","vcegxj","1fww5q4"],   // Wizard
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
};
export const OLD_SLOTS = {
  "Compendium.arneyan.classes.Item.8Le8ihRVsACE6YpP": "bqrw39"
};   // Sorcerer
