// FR 7: anonymous owner-finder chat, opened only after the ownership check.
// Phone numbers, emails and social handles are hidden (FR 7.2); either side can
// report or block (FR 7.3); chats close with the case and are archived 7 days later.
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../lib/api.js";
import { useAction, useApi } from "../../lib/useApi.js";
import { Empty, ErrorNote, Loading, Modal, PageHeading, SuccessNote, timeAgo } from "../../components/ui.jsx";

export default function Messages() {
    const { id } = useParams();
    const navigate = useNavigate();
    const chats = useApi("/chats");
    const list = chats.data?.chats || [];
    const firstId = list[0]?.id;

    useEffect(() => {
        if (!id && firstId && window.innerWidth > 850) navigate(`/messages/${firstId}`, { replace: true });
    }, [id, firstId, navigate]);

    return (
        <div className="content">
            <PageHeading eyebrow="ANONYMOUS CHAT" title="Messages" subtitle="You only see first roles (owner / finder) — never names or numbers. Contact details are hidden automatically." />
            <ErrorNote error={chats.error} onRetry={chats.reload} />
            {chats.loading ? <Loading /> : list.length === 0 ? (
                <Empty icon="✉" title="No conversations" text="A chat opens between owner and finder once a claim is approved." />
            ) : (
                <div className="chat-layout">
                    <div className="chat-list">
                        {list.map(c => (
                            <button key={c.id} className={c.id === id ? "selected" : ""} onClick={() => navigate(`/messages/${c.id}`)}>
                                <span className="chat-avatar">{c.my_role === "owner" ? "F" : "O"}</span>
                                <span>
                                    <b>{c.item_name || c.category} · {c.my_role === "owner" ? "Finder" : "Owner"}</b>
                                    <small>{c.last_message || "No messages yet"}</small>
                                </span>
                                {c.unread > 0 && <em className="nav-count">{c.unread}</em>}
                            </button>
                        ))}
                    </div>
                    {id ? <ChatWindow key={id} id={id} onChange={() => chats.reload(true)} /> : <div className="chat-window"><Empty icon="✉" title="Pick a conversation" /></div>}
                </div>
            )}
        </div>
    );
}

function ChatWindow({ id, onChange }) {
    const chat = useApi(`/chats/${id}`);
    const [text, setText] = useState("");
    const [modal, setModal] = useState(null);
    const [reason, setReason] = useState("");
    const act = useAction();
    const end = useRef(null);
    const reload = chat.reload;

    useEffect(() => {
        const timer = setInterval(() => reload(true), 5000);
        return () => clearInterval(timer);
    }, [reload]);
    // Braces matter: newer browsers make scrollIntoView return a Promise, and an
    // effect must return nothing or a clean-up function (else React crashes the page).
    useEffect(() => {
        end.current?.scrollIntoView({ block: "end" });
    }, [chat.data?.chat?.messages?.length]);

    if (chat.loading) return <div className="chat-window"><Loading /></div>;
    if (chat.error) return <div className="chat-window"><ErrorNote error={chat.error} /></div>;
    const c = chat.data.chat;
    const open = c.status === "open";

    const send = async e => {
        e.preventDefault();
        if (!text.trim()) return;
        const r = await act.run(() => api(`/chats/${id}/messages`, { method: "POST", body: { text } }), null);
        if (r) { setText(""); reload(true); onChange(); }
    };
    const flag = async kind => {
        const r = await act.run(() => api(`/chats/${id}/${kind}`, { method: "POST", body: { reason } }));
        if (r) { setModal(null); setReason(""); reload(true); onChange(); }
    };

    return (
        <div className="chat-window">
            <div className="chat-title">
                <span className="chat-avatar">{c.otherRole === "finder" ? "F" : "O"}</span>
                <span>
                    <b>{c.itemName} · the {c.otherRole}</b>
                    <small>{open ? "Agree on a handover place — then use the QR codes." : `Chat ${c.status}${c.closedAt ? ` ${timeAgo(c.closedAt)}` : ""}.`}</small>
                </span>
                <div className="button-row">
                    <Link className="small-outline" to="/handovers">Handover</Link>
                    {open && <button className="small-outline" onClick={() => setModal("report")}>Report</button>}
                    {open && <button className="small-outline text-danger" onClick={() => setModal("block")}>Block</button>}
                </div>
            </div>

            <div className="chat-messages">
                {c.messages.length === 0 && <p className="muted center">Say hello and agree on a safe place to meet.</p>}
                {c.messages.map(m => (
                    <div key={m.id} className={`chat-bubble ${m.mine ? "mine" : ""}`}>
                        {m.text}
                        <small>{timeAgo(m.created_at)}{m.contained_contact ? " · contact info hidden" : ""}</small>
                    </div>
                ))}
                <div ref={end} />
            </div>

            <ErrorNote error={act.error} />
            <SuccessNote>{act.message && modal === null ? act.message : null}</SuccessNote>
            {open ? (
                <form className="chat-compose" onSubmit={send}>
                    <input value={text} onChange={e => setText(e.target.value)} placeholder="Write a message…" maxLength={1000} aria-label="Message" />
                    <button className="primary-button" disabled={act.busy || !text.trim()}>Send</button>
                </form>
            ) : <p className="muted center">This chat is closed.</p>}

            {modal && (
                <Modal title={modal === "report" ? "Report this chat" : "Block and close this chat"} onClose={() => setModal(null)}>
                    <p>{modal === "report" ? "A security supervisor will review the conversation." : "The chat closes for both of you. You can still finish the handover at the security desk."}</p>
                    <textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder={modal === "report" ? "What happened? (5+ characters)" : "Reason (optional)"} maxLength={500} />
                    <div className="button-row end">
                        <button className="small-outline" onClick={() => setModal(null)}>Cancel</button>
                        <button className="primary-button small" disabled={act.busy || (modal === "report" && reason.trim().length < 5)} onClick={() => flag(modal)}>{modal === "report" ? "Send report" : "Block"}</button>
                    </div>
                </Modal>
            )}
        </div>
    );
}
