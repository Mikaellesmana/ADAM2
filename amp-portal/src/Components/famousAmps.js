// Well-known antimicrobial peptides used as one-click examples on the search
// and prediction pages, so a first try shows a peptide people recognise.
// Sequences are the mature peptides as published.
export const FAMOUS_AMPS = [
  { name: "LL-37",       note: "human cathelicidin",          seq: "LLGDFFRKSKEKIGKEFKRIVQRIKDFLRNLVPRTES" },
  { name: "Magainin 2",  note: "African clawed frog skin",    seq: "GIGKFLHSAKKFGKAFVGEIMNS" },
  { name: "Melittin",    note: "honeybee venom",              seq: "GIGAVLKVLTTGLPALISWIKRKRQQ" },
  { name: "Cecropin A",  note: "silk moth",                   seq: "KWKLFKKIEKVGQNIRDGIIKAGPAVAVVGQATQIAK" },
  { name: "Indolicidin", note: "cow neutrophils",             seq: "ILPWKWPWWPWRR" },
  // The antimicrobial peptide cut from lactoferrin (residues 17-41 of bovine
  // lactoferrin); the whole protein is about 700 residues. ADAM2_000045.
  { name: "Lactoferricin B", note: "from bovine lactoferrin",  seq: "FKCRRWQWRMKKLGAPSITCVRRAF" },
];

// A known non-antimicrobial peptide, so prediction examples show both answers.
export const NON_AMP_CONTROL = { name: "Insulin B chain", note: "hormone, not antimicrobial", seq: "FVNQHLCGSHLVEALYLVCGERGFFYTPKT" };

// FASTA text for one peptide, the header naming it in full.
export const toFasta = (p) => `>${p.name} (${p.note})\n${p.seq}`;
