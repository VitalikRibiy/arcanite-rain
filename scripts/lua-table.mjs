// Minimal reader for Lua data files (WoW SavedVariables and addon tables).
// Reads `NAME = <value>` / `local NAME = <value>` where value is a table,
// string, number, boolean or nil. Not a Lua interpreter.

export function readLuaAssignment(src, name) {
  const re = new RegExp(`(?:^|\\n)\\s*(?:local\\s+)?${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*=\\s*`);
  const m = re.exec(src);
  if (!m) return undefined;
  const p = new Parser(src, m.index + m[0].length);
  return p.value();
}

class Parser {
  constructor(src, pos) { this.s = src; this.i = pos; }

  skip() {
    const s = this.s;
    for (;;) {
      while (this.i < s.length && /\s/.test(s[this.i])) this.i++;
      if (s.startsWith("--", this.i)) {
        const long = /^--\[(=*)\[/.exec(s.slice(this.i, this.i + 10));
        if (long) {
          const end = s.indexOf(`]${long[1]}]`, this.i);
          this.i = end < 0 ? s.length : end + long[1].length + 2;
        } else {
          const nl = s.indexOf("\n", this.i);
          this.i = nl < 0 ? s.length : nl + 1;
        }
        continue;
      }
      return;
    }
  }

  err(msg) { throw new Error(`${msg} at offset ${this.i}: ${JSON.stringify(this.s.slice(this.i, this.i + 40))}`); }

  value() {
    this.skip();
    const c = this.s[this.i];
    if (c === "{") return this.table();
    if (c === '"' || c === "'") return this.string();
    if (c === "[" && /^\[=*\[/.test(this.s.slice(this.i, this.i + 10))) return this.longString();
    const word = /^(?:-?(?:0x[0-9a-fA-F]+|\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|true|false|nil)/.exec(this.s.slice(this.i, this.i + 40));
    if (!word) this.err("Unexpected value");
    this.i += word[0].length;
    const w = word[0];
    return w === "true" ? true : w === "false" ? false : w === "nil" ? null : Number(w);
  }

  string() {
    const q = this.s[this.i++];
    let out = "";
    for (;;) {
      const c = this.s[this.i++];
      if (c === undefined) this.err("Unterminated string");
      if (c === q) return out;
      if (c !== "\\") { out += c; continue; }
      const e = this.s[this.i++];
      const map = { n: "\n", t: "\t", r: "\r", a: "\x07", b: "\b", f: "\f", v: "\v", "\\": "\\", '"': '"', "'": "'", "\n": "\n" };
      if (e in map) out += map[e];
      else if (/\d/.test(e)) { // \ddd decimal byte
        let d = e; while (d.length < 3 && /\d/.test(this.s[this.i])) d += this.s[this.i++];
        out += String.fromCharCode(Number(d));
      } else out += e;
    }
  }

  longString() {
    const m = /^\[(=*)\[/.exec(this.s.slice(this.i, this.i + 10));
    const end = this.s.indexOf(`]${m[1]}]`, this.i);
    const str = this.s.slice(this.i + m[0].length, end);
    this.i = end + m[1].length + 2;
    return str.replace(/^\n/, "");
  }

  table() {
    this.i++; // {
    const arr = [], obj = {};
    let keyed = false;
    for (;;) {
      this.skip();
      if (this.s[this.i] === "}") { this.i++; break; }
      let key;
      if (this.s[this.i] === "[" && !/^\[=*\[/.test(this.s.slice(this.i, this.i + 10))) {
        this.i++;
        key = this.value();
        this.skip();
        if (this.s[this.i++] !== "]") this.err("Expected ]");
        this.skip();
        if (this.s[this.i++] !== "=") this.err("Expected =");
      } else {
        const id = /^[A-Za-z_][A-Za-z0-9_]*\s*=(?!=)/.exec(this.s.slice(this.i, this.i + 80));
        if (id) { key = id[0].replace(/\s*=$/, ""); this.i += id[0].length; }
      }
      const v = this.value();
      if (key === undefined) arr.push(v); else { keyed = true; obj[key] = v; }
      this.skip();
      if (this.s[this.i] === "," || this.s[this.i] === ";") this.i++;
    }
    if (!keyed) return arr;
    arr.forEach((v, n) => { obj[n + 1] = v; });
    return obj;
  }
}
