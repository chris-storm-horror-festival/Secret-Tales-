import { gameAsset } from "@/game/assets";

export type TestId = "spiegel" | "mund" | "ausweis";

export const TEST_IDS: TestId[] = ["spiegel", "mund", "ausweis"];

export type Person = {
  id: string;
  name: string;
  role: string;
  image: string;
  basket: number;
  greeting: string;
  look: string;
  lookMonster: string;
  askPlayer: string;
  ask: string;
  askMonster: string;
  tests: Record<TestId, string>;
  monsterTests: Record<TestId, string>;
  served: string;
  refused: string;
  servedMonster: string;
  refusedMonster: string;
};

export type Encounter = {
  uid: string;
  person: Person;
  monster: boolean;
  /** When this is the monster, one test still reads as human. */
  cleanTest: TestId | null;
};

export type ReadKind = "look" | "ask" | TestId;

const PEOPLE: Person[] = [
  {
    id: "hank",
    name: "Hank Voss",
    role: "Fernfahrer",
    image: gameAsset("/art/hank.jpg"),
    basket: 9,
    greeting: "Kaffee. Schwarz. Und die ohne Filter, die hinter der Kasse hängt.",
    look: "Dunkle Kappe, rotes Flanell, Salz im Bart. Links an der Oberlippe eine alte Narbe, blass, als hätte sie ein Messer vor Jahren nur gestreift. Die Augen sind müde, aber sie gucken dich an, nicht durch dich durch.",
    lookMonster:
      "Dieselbe Kappe, dasselbe Flanell, dieselbe Narbe. Die Haut im Neon ist an den Wangen glatt, fast ohne Poren. Kann das Licht sein. Er blinzelt selten.",
    askPlayer: "Wie war die Strecke?",
    ask: "Nass seit der Baustelle. Der Regen steht quer, der Funk ist tot. Ich hab dreimal gehupt. Keiner hat zurückgehupt. Typisch nachts.",
    askMonster:
      "Trocken. Die Bahn war staubtrocken. Es regnet nicht, wenn ich fahre. Es hat heute nicht geregnet.",
    tests: {
      spiegel:
        "Im Glas der Kühltruhe steht er mit: Kappe, Narbe links, Flanell. Du hebst zwei Finger. Das Spiegelbild hebt zwei Finger, einen Wimpernschlag später, so wie Glas eben träge ist. Es ist seins.",
      mund: "Er zieht die Lippe hoch, genervt. Die Narbe teilt die Oberlippe, im Neon sieht das kurz aus wie ein zweiter Mund. Dahinter eine Reihe Zähne, der linke Eckzahn fehlt. Nichts dahinter. Nichts zu viel.",
      ausweis:
        "Führerschein. Hank Voss, ausgestellt März 2019. Das Foto trägt dieselbe Narbe, dieselbe müde Stirn. Er sagt den Namen, bevor du ihn vorliest: Hank Voss. Steht seit dreißig Jahren so.",
    },
    monsterTests: {
      spiegel:
        "Im Glas steht ein Mann mit Kappe. Die Narbe fehlt. Die Kappe sitzt bei ihm links schief, im Glas rechts. Du hebst die Hand. Das Spiegelbild kaut und hebt nichts. Es lächelt, er nicht.",
      mund: "Er lächelt, weil du ihn darum bittest. Vorne eine normale Reihe, der Eckzahn fehlt, wie man es erwartet. Dann schiebt sich dahinter eine zweite, kleiner, feucht, als hätte der Mund eine Hintertür.",
      ausweis:
        "Führerschein, Hank Voss. Das Foto stimmt, die Narbe auch. Das Ausstellungsdatum ist morgen. Die Tinte glänzt noch. Er liest den Namen von der Karte ab, Silbe für Silbe, als wäre er neu.",
    },
    served: "Er nimmt den Becher, ohne die Zunge zu verbrennen, und geht in den Regen zurück. Der Lkw blinkt einmal auf.",
    refused:
      "Echt jetzt? Er lässt den Becher stehen. Ich schreib dem Bezirk. Nachtschicht, und du schmeißt zahlende Leute raus. Die Tür knallt.",
    servedMonster:
      "Die Kasse springt auf. Hank legt kein Geld hinein. Seine Hände — erst zwei, dann mehr — kommen über das Laminat, und die Neonröhre entscheidet sich, lieber dunkel zu sein.",
    refusedMonster:
      "Er nickt, als hätte er das erwartet. Auf dem Parkplatz springt kein Scheinwerfer an. Die Narbe im Glas der Tür bleibt einen Moment länger als er.",
  },
  {
    id: "mira",
    name: "Mira Solano",
    role: "Schülerin",
    image: gameAsset("/art/mira.jpg"),
    basket: 12,
    greeting: "Nur Guthaben fürs Handy. Und… die Tür fällt ins Schloss, oder?",
    look: "Nasse Kapuze, schwarzer Hoodie, ein kleiner Stecker in der Nase, Kabel um den Hals. Sie schaut immer wieder zur Scheibe. Akne an der Stirn, echt, nicht geschminkt.",
    lookMonster:
      "Dieselbe Kapuze, dasselbe nasse Haar. Sie atmet, aber der Atem beschlägt das Glas vor ihr nicht. Kann der Abstand sein.",
    askPlayer: "Wartet jemand draußen?",
    ask: "Mein Bruder im Auto. Er hupt nicht. Er sagt, nachts hupt man nicht, sonst denken die Leute, es ist ein Notfall. Es regnet ihm auf die Haube.",
    askMonster: "Niemand. Auch kein Auto. Draußen ist es trocken, da wartet man nicht.",
    tests: {
      spiegel:
        "Im Kühlregal: Kapuze, nasse Strähnen, der Stecker. Sie dreht sich zur Tür. Das Spiegelbild dreht sich mit. Es zittert, sie auch.",
      mund: "Sie verzieht den Mund, peinlich berührt. Eine Reihe, leicht schief, ein Backenzahn noch nicht ganz da. Jugend, kein zweiter Kiefer.",
      ausweis:
        "Sie tastet. Vergessen, sagt sie. Dann die Innentasche. Schülerausweis, Mira Solano, September 2022. Das Foto ist sie, genervt, nasse Haare. Sie sagt den Namen, ohne hinzusehen.",
    },
    monsterTests: {
      spiegel:
        "Im Glas die Kapuze. Du bittest sie, den Kopf zu neigen. Sie tut es. Das Spiegelbild bleibt gerade und sieht dich an, nicht sie. Der Stecker sitzt im Glas auf der anderen Seite.",
      mund: "Sie öffnet den Mund nur einen Spalt. Vorne normale Zähne. Ganz hinten, wo die Weisheitszähne wären, sitzt eine zweite, kleinere Reihe, ordentlich wie Besteck.",
      ausweis:
        "Schülerausweis, Mira Solano. Das Foto stimmt. Ausgestellt: morgen. Sie liest den Namen laut von der Karte, als würde sie ihn üben.",
    },
    served: "Sie tippt das Guthaben ein, murmelt danke und rennt in den Regen. Ein dunkles Auto blinkt nicht, aber es ist da.",
    refused:
      "Wegen was? Ihre Stimme kippt. Ich sag meinem Bruder, der schreibt eine Bewertung. Ihr seid die einzige Tankstelle bis zur Abfahrt.",
    servedMonster:
      "Das Handy-Guthaben braucht kein Handy. Mira legt die Hände auf den Tresen, und die Finger sind einen zu viel, dann noch einen. Die Tür hinter ihr ist schon zu.",
    refusedMonster:
      "Sie zieht die Kapuze enger und geht. Der Regen auf der Scheibe läuft um die Stelle, wo ihr Kopf war, herum. Draußen steht kein Auto.",
  },
  {
    id: "elsa",
    name: "Elsa Keller",
    role: "Rentnerin",
    image: gameAsset("/art/elsa.jpg"),
    basket: 6,
    greeting: "Einen Liter Milch und die Zeitung von gestern. Die von heute lügt schon am Morgen.",
    look: "Kamelhaarner Mantel, feuchtes graues Haar, eine Perle am Ohr. Falten, die von Lachen kommen und von anderem. Sie stellt nichts ab, sie hält die Hände gefaltet.",
    lookMonster:
      "Derselbe Mantel, dieselbe Perle. Die Falten sind da, aber sie sitzen wie aufgezeichnet, alle gleich tief. Sie riecht nicht nach Regen, obwohl der Mantel nass aussieht.",
    askPlayer: "Sind Sie allein unterwegs?",
    ask: "Seit mein Mann nicht mehr fährt, hole ich die Milch selbst. Er sitzt nicht im Wagen. Er ist seit drei Jahren tot. Das Auto mag die Stille, ich nicht. Draußen gießt es, ich beeile mich.",
    askMonster: "Allein, ja. Es ist trocken heute Nacht. Die Milch bleibt trocken. Niemand fehlt.",
    tests: {
      spiegel:
        "Im Glas: der Mantel, die Perle, die gefalteten Hände. Sie nickt dir zu. Das Spiegelbild nickt auch, alt und ein bisschen steif, aber es ist ihres. Der Regen auf ihrem Haar glänzt hier und dort.",
      mund: "Sie lächelt mit einer Prothese, eine Reihe, sehr gleichmäßig, ein bisschen zu weiß. Dritte Zähne, sagt sie, bevor du fragst. Nichts dahinter. Das Zahnfleisch ist ihres.",
      ausweis:
        "Personalausweis, Elsa Keller, ausgestellt 1998, Eselsohren. Das Foto ist jünger, aber die Perle und die Augenlinie stimmen. Sie schnaubt den Namen, ohne abzulesen: Elsa Keller. Seit das Foto noch geschmeichelt hat.",
    },
    monsterTests: {
      spiegel:
        "Im Glas der Mantel. Die Perle hängt am anderen Ohr. Sie faltet die Hände neu. Das Spiegelbild lässt die Hände hängen und schaut zur Decke, nicht zu dir.",
      mund: "Die Prothese ist vorne, weiß und ordentlich. Als sie „ah“ sagt, klappt dahinter etwas auf: eine zweite Reihe, klein, spitz, nicht aus Kunststoff.",
      ausweis:
        "Ausweis: Elsa Keller. Das alte Foto stimmt beinahe. Das Datum der Ausstellung ist morgen, in einer Schrift, die auf dem alten Karton fremd wirkt. Sie buchstabiert den Namen vom Ausweis ab.",
    },
    served: "Sie zahlt in Münzen, genau passend, und hält die Milch unter dem Mantel in den Regen.",
    refused:
      "Sie wird nicht laut. Das ist schlimmer. Ich hole die Milch seit Jahren hier. Morgen früh rufe ich Herrn Pohl an. Er hat die Schicht früher selbst gemacht.",
    servedMonster:
      "Die Münzen sind warm, fast körperwarm. Elsa greift nicht nach der Milch. Sie greift nach der Kante des Tresens und zieht sich näher, als hätte sie keine Knie, die sie aufhalten.",
    refusedMonster:
      "Sie bedankt sich trotzdem. Höflich. Auf dem Parkplatz bleibt der Regen unberührt: keine Schritte, keine Reifen. Die Perle im Glas blinkt noch, als die Tür schon zu ist.",
  },
  {
    id: "jonas",
    name: "Jonas Adler",
    role: "Außendienst",
    image: gameAsset("/art/jonas.jpg"),
    basket: 84,
    greeting: "Super, Säule zwei. Quittung auf die Firma, nicht auf meinen Namen. Bitte.",
    look: "Zerknitterter Anzug, Krawatte lose, Bartschatten. Ein goldener Ring. Er sieht aus, als hätte er im Auto geschlafen, und so riecht er auch: nasse Wolle und Kaffee.",
    lookMonster:
      "Derselbe Anzug, derselbe Ring. Die Wolle ist trocken. Kein Regen in den Schultern, obwohl er gerade durch die Tür kam. Seine Augen folgen dir eine Idee zu spät.",
    askPlayer: "Auf welchen Namen die Quittung?",
    ask: "Nordlicht Logistik. Ich heiße Jonas Adler, aber die Spesen wollen die Firma. Lange Woche, verwechsle ich manchmal selbst. Draußen ist die Scheibe voller Regen, Säule zwei säuft gerade.",
    askMonster:
      "Jonas Adler. Den Namen habe ich heute bekommen. Die Straße war staubig. Kein Regen. Die Säule ist trocken.",
    tests: {
      spiegel:
        "Im Glas: Anzug, lose Krawatte, Ring an der linken Hand. Er streicht sich über die Stirn. Das Spiegelbild auch, inklusive der müden Grimasse. Es gehört ihm.",
      mund: "Kaffeefleck auf einem Schneidezahn, sonst eine normale Reihe, leicht gelb, ein Backenzahn mit Füllung. Er macht den Mund schnell wieder zu. Nichts Zweites.",
      ausweis:
        "Ausweis, Jonas Adler, ausgestellt Juni 2021. Foto mit mehr Haar, gleicher Ring am Bildrand, wo die Hand mit ins Foto gerutscht ist. Er sagt den Namen genervt, ohne hinzusehen. Die Firma ist Nordlicht, nicht er.",
    },
    monsterTests: {
      spiegel:
        "Im Glas der Anzug. Der Ring fehlt. Er hebt die linke Hand, das Spiegelbild hebt die rechte und trägt keinen Ring. Es grinst breiter als er.",
      mund: "Vorne Kaffeezähne, überzeugend. Dann, ohne dass er den Kiefer weiter öffnet, wird dahinter eine zweite Reihe sichtbar, sauber, als wäre sie nur eingeblendet.",
      ausweis:
        "Ausweis auf den Namen Jonas Adler. Foto fast richtig. Ausstellungsdatum: morgen. Er liest den Namen vom Plastik ab und nickt, als würde er ihn erst jetzt genehmigen.",
    },
    served: "Er unterschreibt die Quittung mit dem Firmennamen, tankt im Regen weiter und hupt nicht.",
    refused:
      "Das ist ein Dienstwagen. Er wird leise und scharf. Nordlicht schreibt Ihre Zentrale. Viel Spaß mit der Nachtschicht, die ist dann Ihre letzte.",
    servedMonster:
      "Die Quittung bleibt leer. Jonas lächelt zum ersten Mal richtig, und der Mund hat Platz für mehr als ein Lächeln. Die Neonröhre reißt mit einem Ton, der kein Summen mehr ist.",
    refusedMonster:
      "Er steckt den Ausweis ein, als wäre nichts gewesen. Säule zwei bleibt dunkel. Niemand tankt. Der Regen zeichnet kein Profil auf dem Asphalt nach.",
  },
  {
    id: "idris",
    name: "Idris Mensah",
    role: "Pflege",
    image: gameAsset("/art/idris.jpg"),
    basket: 8,
    greeting: "Irgendwas Warmes. Ich komme aus der Spätschicht, der Ausweis klebt noch am Kittel.",
    look: "Petrolfarbene Kasacks unter einer dunklen Jacke, kurzer Bart, ein leerer Ausweishalter an der Schnur. Die Augen sind rot am Rand, so wie Augen um vier Uhr morgens, nicht so wie Augen von Tieren.",
    lookMonster:
      "Dieselben Kasacks, derselbe Bart. Der Ausweishalter schwingt, obwohl er stillsteht. Die Augen sind klar, nicht rot. Zu ausgeruht für diese Uhrzeit, oder zu neu.",
    askPlayer: "Lange Schicht gehabt?",
    ask: "Zwölf Stunden. Ein Patient hat mich den ganzen Flur lang mit einem anderen Namen gerufen. Ich habe mich umgedreht. Da war niemand. Draußen regnet es so, dass ich fast im Auto geblieben wäre.",
    askMonster: "Ruhige Schicht. Niemand hat gerufen. Draußen ist es klar, kein Regen, gute Sicht.",
    tests: {
      spiegel:
        "Im Glas: Kasack, Bart, die leere Schlaufe. Er reibt sich ein Auge. Das Spiegelbild reibt dasselbe Auge. Müde, deckungsgleich, seins.",
      mund: "Er gähnt, bevor er lächelt. Eine Reihe, gleichmäßig, ein Eckzahn etwas länger, nichts dahinter. Der Gähnreflex ist echt: Der Kiefer knackt.",
      ausweis:
        "Dienstausweis ohne Logo, der Name steht klar: Idris Mensah, ausgestellt 2023. Er tippt auf den Namen, ohne zu lesen. Idris. Nachtschicht drei. Steht auch auf dem Dienstplan.",
    },
    monsterTests: {
      spiegel:
        "Im Glas der Kasack. Du bittest ihn, die Jacke zu schließen. Er tut es. Das Spiegelbild lässt sie offen und neigt den Kopf zur anderen Seite. Es blinzelt nicht mit ihm.",
      mund: "Das Gähnen wirkt richtig. Hinter den normalen Zähnen sitzt eine zweite Reihe, klein und trocken, wie Milchzähne, die jemand vergessen hat zu verlieren.",
      ausweis:
        "Dienstausweis, Idris Mensah. Das Foto ist er. Ausgestellt morgen. Er liest den Vornamen zweimal vor, betont ihn falsch, dann richtig, als würde er nachjustieren.",
    },
    served: "Er nimmt den Becher mit beiden Händen, dankt leise und verschwindet in einen Regen, der ihn sofort durchnässt.",
    refused:
      "Er ist zu müde für einen Streit und führt ihn trotzdem. Ich schreibe das dem Träger. Ihr schmeißt Pflegepersonal raus und lasst die Lkw-Fahrer stehen, wette ich.",
    servedMonster:
      "Der Becher bleibt voll. Idris legt die Schnur des Ausweises auf den Tresen wie ein Angebot. Als du nicht danach greifst, greift er nach dir. Die Jacke fällt nicht, sie bleibt stehen, als wäre niemand drin gewesen.",
    refusedMonster:
      "Er geht ohne den Kaffee. Der Regen auf dem Parkplatz öffnet sich nicht um einen Körper. Die Schlaufe im Türglas schwingt noch, die Tür nicht.",
  },
  {
    id: "leah",
    name: "Leah Orth",
    role: "Werkstatt",
    image: gameAsset("/art/leah.jpg"),
    basket: 22,
    greeting: "Öl für den Rasenmäher. Nicht fragen. Und Streichhölzer.",
    look: "Grauer Overall, Haare hochgesteckt, ein dunkler Fleck am Kragen. Die Hände hält sie halb unter der Tresenkante, die Nägel kurz, ein Ölsäum darunter. Der Blick ist eher gelangweilt als freundlich.",
    lookMonster:
      "Derselbe Overall, derselbe Dutt. Der Ölsäum unter den Nägeln fehlt, die Hände sind sauber wie frisch gewaschen, obwohl sie Öl will. Sie steht sehr gerade, wie aufgehängt.",
    askPlayer: "Die Werkstatt hat doch zu.",
    ask: "Hat sie. Ich schlafe manchmal in der Grube, wenn die Heizung in der Wohnung spinnt. Unten ist es warm. Unten antwortet das Echo manchmal mit einer anderen Stimme. Alte Rohre. Und ja, es schüttet, ich bin durch die Pfütze vor eurer Tür gelaufen.",
    askMonster:
      "Die Werkstatt ist offen. Ich schlafe nie dort. Es hat seit Tagen nicht geregnet. Die Pfütze gibt es nicht.",
    tests: {
      spiegel:
        "Im Glas: Dutt, Overall, der Fleck am Kragen auf derselben Seite. Sie hebt eine ölige Hand. Das Spiegelbild hebt sie mit, Fleck und alles. Es gehört ihr.",
      mund: "Sie grinst schief. Eine Reihe, ein Schneidezahn mit einer kleinen Ecke ab. Sechser-Schlüssel, lange Geschichte. Nichts dahinter.",
      ausweis:
        "Ausweis, Leah Orth, ausgestellt August 2020. Foto mit offenem Haar, gleicher Mundwinkel. Sie sagt den Namen, bevor du ihn ganz gelesen hast, und dass das Öl nicht für ein Feuer ist.",
    },
    monsterTests: {
      spiegel:
        "Im Glas der Overall. Der Fleck am Kragen sitzt auf der anderen Seite. Sie hebt die rechte Hand, das Spiegelbild die linke, und die gehobene Hand im Glas ist sauber und ohne Öl.",
      mund: "Der angeschlagene Schneidezahn ist da. Hinter der Reihe schiebt sich eine zweite, metallisch im Neon, zu regelmäßig für Zähne, zu nass für Werkzeug.",
      ausweis:
        "Ausweis auf Leah Orth. Foto fast richtig. Das Datum ist morgen. Sie liest den Namen langsam vom Karton, als wäre es eine Bestellung.",
    },
    served: "Sie zahlt bar, steckt die Streichhölzer in die Brusttasche und tritt in den Regen, als würde er ihr gehören.",
    refused:
      "Öl verkauft ihr an jeden Rasen. Sie tippt schon auf dem Handy. Bewertung kommt, bevor ich am Tor bin. Viel Spaß mit der leeren Kasse.",
    servedMonster:
      "Die Streichhölzer bleiben liegen. Leah beugt sich über den Tresen weiter, als der Rücken erlaubt, und das Neon macht aus ihrem Schatten etwas mit zu vielen Gelenken.",
    refusedMonster:
      "Sie lässt das Öl stehen. Draußen geht in der Werkstatt kein Licht an. Der Regen füllt ihre Fußspur nicht, weil keine da ist.",
  },
  {
    id: "pavel",
    name: "Pavel Nowak",
    role: "Vertreter",
    image: gameAsset("/art/pavel.jpg"),
    basket: 11,
    greeting:
      "Eine Waschkarte. Und haben Sie gesehen, wie viele Beine mein Schatten hat? Neon macht Spaß. War ein Witz.",
    look: "Beiger Mantel, dünner Schnurrbart, schütteres Haar, Hemd mit kleinem Muster. Das Lächeln ist höflich und ein bisschen aufgesetzt, so wie Leute lächeln, die den ganzen Tag klingeln.",
    lookMonster:
      "Derselbe Mantel, derselbe Bart. Das Lächeln setzt nicht an und hört nicht auf, es ist einfach da. Der Stoff nimmt das Neon nicht an, er bleibt in einer eigenen Helligkeit.",
    askPlayer: "Was verkaufen Sie?",
    ask: "Staubsauger. Tür zu Tür, und nachts nur die Tankstellen, weil da noch jemand wach ist. Humor ist inklusive, die Beine vom Schatten sind zwei. Es regnet mir in die Mustertasche, ich will nur die Karte und dann weiter.",
    askMonster:
      "Ich verkaufe nichts. Ich bin hereingekommen, weil die Tür auf war. Schönes trockenes Wetter heute Nacht. Kein Regen in der Tasche.",
    tests: {
      spiegel:
        "Im Glas: Mantel, Bart, das kleine Muster am Kragen. Er winkt albern. Das Spiegelbild winkt albern, zwei Arme, soweit das Glas reicht. Es ist seins. Der Witz war ein Witz.",
      mund: "Er lächelt schon. Eine Reihe, leicht unregelmäßig, ein Zahn steht einen Millimeter vor. Menschlich unordentlich. Keine zweite Reihe, auch wenn er den Mund extra weit macht, um den Witz totzuschlagen.",
      ausweis:
        "Ausweis, Pavel Nowak, ausgestellt Januar 2016, Ecke geknickt. Foto mit mehr Haar, gleicher Bart. Er kennt den Namen, ohne zu lesen, und sagt, die Firma steht nicht drauf, er ist selbstständig. Leider.",
    },
    monsterTests: {
      spiegel:
        "Im Glas der Mantel. Er winkt mit rechts. Das Spiegelbild winkt nicht, es steht mit hängenden Armen und hat den Bart auf der anderen Seite. Hinter ihm, im Glas, sind mehr Schultern als vor der Truhe.",
      mund: "Vorne normale Zähne, einer steht vor. Dann macht er den Mund nicht weiter auf, und trotzdem wird dahinter eine zweite Reihe sichtbar, klein, vollständig, wie ein Lächeln unter dem Lächeln.",
      ausweis:
        "Ausweis, Pavel Nowak. Das Foto stimmt fast, der Knick auch. Das Ausstellungsdatum ist morgen, die Ecke ist neu geknickt, das Papier noch hell. Er liest den Namen vor wie eine Vokabel.",
    },
    served: "Er kauft die Karte, wiederholt den Schattenwitz nicht und geht in den Regen, Mustertasche über dem Kopf.",
    refused:
      "Das Lächeln bleibt, die Stimme nicht. Ich verkaufe Staubsauger, keine Schwierigkeiten. Ihre Zentrale hört trotzdem von mir. Heute noch.",
    servedMonster:
      "Die Waschkarte rutscht über den Tresen, ohne dass jemand sie schiebt. Pavel legt beide Hände daneben. Dann legt er noch welche daneben. Die Kasse klingelt von allein.",
    refusedMonster:
      "Er bedankt sich für die Aufmerksamkeit, sehr korrekt. Auf dem Asphalt bleibt die Mustertasche unsichtbar. Der Schatten an der Tür hat Beine und dann keine mehr.",
  },
];

function shuffle<T>(list: readonly T[], rng: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = copy[i];
    const b = copy[j];
    if (a === undefined || b === undefined) continue;
    copy[i] = b;
    copy[j] = a;
  }
  return copy;
}

export function buildShift(rng: () => number = Math.random): Encounter[] {
  const cast = shuffle(PEOPLE, rng).slice(0, 5);
  const monsterAt = Math.floor(rng() * cast.length);
  const clean = TEST_IDS[Math.floor(rng() * TEST_IDS.length)] ?? "spiegel";
  return cast.map((person, i) => {
    const monster = i === monsterAt;
    return {
      uid: `${person.id}-${i}-${monster ? "x" : "h"}`,
      person,
      monster,
      cleanTest: monster ? clean : null,
    };
  });
}

export function readCopy(e: Encounter, kind: ReadKind): { title: string; body: string } {
  const p = e.person;
  if (kind === "look") {
    return { title: "Ansehen", body: e.monster ? p.lookMonster : p.look };
  }
  if (kind === "ask") {
    return { title: p.askPlayer, body: e.monster ? p.askMonster : p.ask };
  }
  const titles: Record<TestId, string> = {
    spiegel: "Spiegel",
    mund: "Mund",
    ausweis: "Ausweis",
  };
  const fail = e.monster && e.cleanTest !== kind;
  return { title: titles[kind], body: fail ? p.monsterTests[kind] : p.tests[kind] };
}

export function euro(n: number): string {
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
  }).format(n);
}

export function clockLabel(index: number): string {
  const mins = 22 * 60 + 41 + index * 13;
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export const SAVE_KEY = "laststop.v1";

export type Best = { bestStreak: number; bestCash: number };

export function readBest(): Best {
  if (typeof window === "undefined") return { bestStreak: 0, bestCash: 0 };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { bestStreak: 0, bestCash: 0 };
    const v = JSON.parse(raw) as Partial<Best>;
    return {
      bestStreak: typeof v.bestStreak === "number" ? v.bestStreak : 0,
      bestCash: typeof v.bestCash === "number" ? v.bestCash : 0,
    };
  } catch {
    return { bestStreak: 0, bestCash: 0 };
  }
}

export function writeBest(best: Best) {
  localStorage.setItem(SAVE_KEY, JSON.stringify(best));
}
