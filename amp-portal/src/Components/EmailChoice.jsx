import { useEffect, useRef, useState } from "react";

// NTOU's webmail runs Mail2000. It has no link that opens a new message with
// the recipient filled in, so that choice copies the address and opens the
// sign-in page; the visitor pastes it into the To field.
const MAIL2000 = "https://mail.ntou.edu.tw/";

const gmailCompose = (email) =>
  `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}`;

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, or a page served without a secure context.
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    area.remove();
    return ok;
  }
}

/**
 * A person's name that, when clicked, asks which mail service to write from:
 * Gmail (opens a new message to them) or NTOU Mail2000 (copies the address
 * and opens the NTOU mail sign-in).
 */
export default function EmailChoice({ name, email, className = "" }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = () => {
    setNote("");
    setOpen((v) => !v);
  };

  const pickMail2000 = async () => {
    const ok = await copyText(email);
    setNote(ok ? "Address copied. Paste it into the To field." : `Write to ${email}`);
  };

  const pickCopy = async () => {
    const ok = await copyText(email);
    setNote(ok ? "Address copied." : "Could not copy; select the address above.");
  };

  return (
    <span className="mailpick" ref={wrapRef}>
      <style>{`
        .mailpick { position: relative; display: inline-block; }
        /* Fade-in sections each form their own layer, so lift the one holding
           an open menu above the sections that follow it. */
        [data-fade]:has(.mailpick-menu) { position: relative; z-index: 40; }
        .mailpick-name {
          font: inherit; color: inherit; background: none; border: none; padding: 0; cursor: pointer;
          border-bottom: 1px solid rgba(168,0,0,0.35);
        }
        .mailpick-name:hover, .mailpick-name[aria-expanded="true"] { color: var(--accent); border-bottom-color: var(--accent); }
        .mailpick-menu {
          position: absolute; top: calc(100% + 8px); left: 0; z-index: 30;
          width: 260px; background: #fff; border: 1px solid var(--border, #ddd); border-radius: 8px;
          box-shadow: 0 10px 28px rgba(0,0,0,0.12); padding: 10px; font-size: 13px; font-weight: 400;
        }
        .mailpick-addr {
          font-family: var(--mono, monospace); font-size: 11.5px; color: var(--muted, #666);
          padding: 2px 6px 8px; user-select: all; word-break: break-all;
        }
        .mailpick-opt {
          display: flex; align-items: center; gap: 10px; width: 100%; box-sizing: border-box;
          padding: 8px; border-radius: 6px; color: #1a1a1a; text-decoration: none; text-align: left;
          background: none; border: none; font: inherit; cursor: pointer;
        }
        .mailpick-opt:hover, .mailpick-opt:focus-visible { background: rgba(168,0,0,0.06); outline: none; }
        .mailpick-badge {
          flex-shrink: 0; width: 26px; height: 26px; border-radius: 6px; display: grid; place-items: center;
          font-size: 11px; font-weight: 700; color: #fff;
        }
        .mailpick-opt small { display: block; color: var(--muted, #666); font-size: 11.5px; }
        .mailpick-copy { font-size: 12px; color: var(--muted, #666); padding: 6px 8px; }
        .mailpick-note { margin: 6px 8px 2px; font-size: 12px; color: #2e7d32; }
      `}</style>

      <button
        type="button"
        className={`mailpick-name ${className}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Email ${email}`}
        onClick={toggle}
      >
        {name}
      </button>

      {open && (
        <span className="mailpick-menu" role="menu" aria-label={`Email ${name}`}>
          <span className="mailpick-addr" style={{ display: "block" }}>{email}</span>

          <a
            className="mailpick-opt"
            role="menuitem"
            href={gmailCompose(email)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
          >
            <span className="mailpick-badge" style={{ background: "#d93025" }}>G</span>
            <span>
              Gmail
              <small>Opens a new message to {name}</small>
            </span>
          </a>

          <a
            className="mailpick-opt"
            role="menuitem"
            href={MAIL2000}
            target="_blank"
            rel="noopener noreferrer"
            onClick={pickMail2000}
          >
            <span className="mailpick-badge" style={{ background: "#1d5fa8" }}>M</span>
            <span>
              NTOU Mail2000
              <small>Copies the address and opens NTOU mail</small>
            </span>
          </a>

          <button type="button" className="mailpick-opt mailpick-copy" role="menuitem" onClick={pickCopy}>
            Copy address only
          </button>

          {note && <span className="mailpick-note" style={{ display: "block" }} role="status">{note}</span>}
        </span>
      )}
    </span>
  );
}
