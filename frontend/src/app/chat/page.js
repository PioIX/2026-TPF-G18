"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import useSocket from "@/hooks/useSocket";
import { AcademicLayout } from "@/components/academic/AcademicPage";
import styles from "./chat-page.module.css";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

function ChatAvatar({ src, label }) {
  const [imagenFallida, setImagenFallida] = useState(false);
  const inicial = (label || "U").trim().charAt(0).toLocaleUpperCase("es-AR") || "U";
  return <span className={styles.avatarFrame} role="img" aria-label={label ? `Foto de ${label}` : "Avatar"}>
    {src && !imagenFallida ? <img src={src} alt="" onError={() => setImagenFallida(true)} /> : <span className={styles.avatarFallback} aria-hidden="true">{inicial}</span>}
  </span>;
}

export default function ChatPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [nombreCompletoUsuario, setNombreCompletoUsuario] = useState("");
  const [chats, setChats] = useState([]);
  const [loadingChats, setLoadingChats] = useState(true);
  const [active, setActive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [editingContent, setEditingContent] = useState("");
  const [savingMessage, setSavingMessage] = useState(false);
  const [search, setSearch] = useState("");
  //AGREGADO
  const [typingUser, setTypingUser] = useState("");
  //AGREGADO
  const [creating, setCreating] = useState(false);
  const [createType, setCreateType] = useState("direct");
  const [email, setEmail] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupEmails, setGroupEmails] = useState("");
  const [error, setError] = useState("");
  const endRef = useRef(null);
  const activeRef = useRef(null);
  //AGREGADO
  const typingTimerRef = useRef(null);
  const lastTypingRef = useRef(0);
  //AGREGADO
  const { socket, conectado } = useSocket(user?.id_usuario);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("educalink_usuario");
      if (!saved) { router.replace("/login"); return; }
      setUser(JSON.parse(saved));
    } catch { router.replace("/login"); }
  }, [router]);

  useEffect(() => {
    if (!user?.id_usuario) return undefined;
    let vigente = true;
    fetch(`${API}/usuarios/${user.id_usuario}/perfil`)
      .then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.error || "No se pudo cargar el perfil."); return data.perfil; })
      .then((perfil) => { if (vigente) setNombreCompletoUsuario([perfil?.nombre, perfil?.apellido].map((parte) => String(parte || "").trim()).filter(Boolean).join(" ")); })
      .catch(() => {});
    return () => { vigente = false; };
  }, [user?.id_usuario]);

  const loadChats = useCallback(async () => {
    if (!user?.id_usuario) return;
    setLoadingChats(true);
    try {
      const response = await fetch(`${API}/chats/${user.id_usuario}`);
      const data = await response.json();
      if (response.ok) setChats(data);
    } catch { setError("No se pudo conectar con el servidor de EducaLink."); }
    finally { setLoadingChats(false); }
  }, [user]);

  useEffect(() => { loadChats(); }, [loadChats]);
  useEffect(() => { activeRef.current = active?.id || null; }, [active]);
  useEffect(() => {
    if (!socket) return undefined;
    const receive = (message) => {
      //AGREGADO
      setTypingUser("");
      //AGREGADO
      if (Number(activeRef.current) === Number(message.chat_id)) setMessages((items) => [...items, message]);
      loadChats();
    };
    const updateMessage = (message) => {
      if (Number(activeRef.current) === Number(message.chat_id)) {
        setMessages((items) => items.map((item) => Number(item.id) === Number(message.id) ? message : item));
      }
      loadChats();
    };
    const removeMessage = ({ id, chat_id: chatId }) => {
      if (Number(activeRef.current) === Number(chatId)) {
        setMessages((items) => items.filter((item) => Number(item.id) !== Number(id)));
        setEditingMessageId((current) => Number(current) === Number(id) ? null : current);
      }
      loadChats();
    };
    //AGREGADO
    const someoneTyping = ({ chat_id: chatId, username }) => {
      if (Number(activeRef.current) !== Number(chatId)) return;
      setTypingUser(username || "Alguien");
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => setTypingUser(""), 2000);
    };
    const refreshChats = () => loadChats();
    socket.on("alguien_escribe", someoneTyping);
    socket.on("participantes_actualizados", refreshChats);
    //AGREGADO
    socket.on("nuevo_mensaje", receive);
    socket.on("mensaje_editado", updateMessage);
    socket.on("mensaje_eliminado", removeMessage);
    return () => {
      //AGREGADO
      socket.off("alguien_escribe", someoneTyping);
      socket.off("participantes_actualizados", refreshChats);
      clearTimeout(typingTimerRef.current);
      //AGREGADO
      socket.off("nuevo_mensaje", receive);
      socket.off("mensaje_editado", updateMessage);
      socket.off("mensaje_eliminado", removeMessage);
    };
  }, [socket, loadChats]);
  useEffect(() => { if (endRef.current) endRef.current.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  async function selectChat(chat) {
    if (active && socket) socket.emit("leave_chat", active.id);
    setActive(chat); activeRef.current = chat.id; setMessages([]); setTypingUser(""); //AGREGADO
    try {
      const response = await fetch(`${API}/chats/${chat.id}/mensajes?usuarioId=${user.id_usuario}`);
      const data = await response.json();
      if (response.ok) setMessages(data); else setError(data.error || "No se pudieron cargar los mensajes.");
    } catch { setError("No se pudo conectar con el servidor."); }
    socket?.emit("join_chat", chat.id);
  }

  async function createChat(event) {
    event.preventDefault(); setError("");
    try {
      const response = await fetch(`${API}/chats/nuevo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id_usuario, emailOtro: email.trim() }) });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "No se pudo crear el chat."); return; }
      setCreating(false); setEmail(""); await loadChats();
      const refreshed = await fetch(`${API}/chats/${user.id_usuario}`).then((r) => r.json());
      setChats(refreshed);
      const created = refreshed.find((chat) => Number(chat.id) === Number(data.chatId));
      if (created) selectChat(created);
    } catch { setError("No se pudo conectar con el servidor."); }
  }

  async function createGroup(event) {
    event.preventDefault(); setError("");
    const emails = [...new Set(groupEmails.split(/[\s,;]+/).map((item) => item.trim()).filter(Boolean))];
    if (emails.length < 2) { setError("Ingresá al menos dos correos de participantes, además del tuyo."); return; }
    if (emails.some((item) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item))) { setError("Revisá el formato de los correos. Podés separarlos con comas, espacios o punto y coma."); return; }
    try {
      const response = await fetch(`${API}/chats/grupo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id_usuario, emails, nombreGrupo: groupName.trim() }) });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "No se pudo crear el grupo."); return; }
      setCreating(false); setCreateType("direct"); setGroupName(""); setGroupEmails("");
      const refreshed = await fetch(`${API}/chats/${user.id_usuario}`).then((r) => r.json());
      setChats(refreshed);
      const created = refreshed.find((chat) => Number(chat.id) === Number(data.chatId));
      if (created) selectChat(created);
    } catch { setError("No se pudo conectar con el servidor."); }
  }

  function sendMessage(event) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || !active || !socket || !conectado) return;
    socket.emit("enviar_mensaje", { chat_id: active.id, contenido: content });
    setDraft("");
  }

  //AGREGADO
  function handleDraftChange(event) {
    setDraft(event.target.value);
    const ahora = Date.now();
    if (socket && active && conectado && ahora - lastTypingRef.current > 1000) {
      lastTypingRef.current = ahora;
      socket.emit("escribiendo", { chat_id: active.id, username: nombreCompletoUsuario || user.username });
    }
  }
  //AGREGADO

  function beginEdit(message) {
    setEditingMessageId(message.id);
    setEditingContent(message.contenido);
    setError("");
  }

  async function saveMessage(event, message) {
    event.preventDefault();
    const contenido = editingContent.trim();
    if (!contenido || savingMessage) return;
    setSavingMessage(true);
    setError("");
    try {
      const response = await fetch(`${API}/chats/${active.id}/mensajes/${message.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuarioId: user.id_usuario, contenido }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "No se pudo editar el mensaje.");
        return;
      }
      setMessages((items) => items.map((item) => Number(item.id) === Number(data.id) ? data : item));
      setEditingMessageId(null);
      setEditingContent("");
      await loadChats();
    } catch {
      setError("No se pudo conectar con el servidor.");
    } finally {
      setSavingMessage(false);
    }
  }

  async function deleteMessage(message) {
    if (!window.confirm("¿Eliminar este mensaje para todos en el chat?")) return;
    setError("");
    try {
      const response = await fetch(`${API}/chats/${active.id}/mensajes/${message.id}?usuarioId=${user.id_usuario}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "No se pudo eliminar el mensaje.");
        return;
      }
      setMessages((items) => items.filter((item) => Number(item.id) !== Number(message.id)));
      await loadChats();
    } catch {
      setError("No se pudo conectar con el servidor.");
    }
  }

  //AGREGADO2
  async function leaveGroup() {
    if (!active?.es_grupo) return;
    if (!window.confirm(`¿Salir del grupo "${active.nombre}"?`)) return;
    setError("");
    try {
      const response = await fetch(`${API}/chats/${active.id}/participantes/${user.id_usuario}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "No se pudo salir del grupo."); return; }
      socket?.emit("leave_chat", active.id);
      setActive(null);
      setMessages([]);
      await loadChats();
    } catch { setError("No se pudo conectar con el servidor."); }
  }

  async function addParticipant() {
    const correo = window.prompt("Correo de la persona que querés agregar al grupo:");
    if (!correo || !correo.trim()) return;
    setError("");
    try {
      const response = await fetch(`${API}/chats/${active.id}/participantes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuarioId: user.id_usuario, email: correo.trim() }),
      });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "No se pudo agregar al participante."); return; }
      window.alert("Participante agregado.");
    } catch { setError("No se pudo conectar con el servidor."); }
  }
  //AGREGADO2

  const filtered = chats.filter((chat) => (chat.nombre || "").toLowerCase().includes(search.toLowerCase()));
  if (!user) return <main><LoadingSpinner label="Cargando EducaLink…" /></main>;

  const links = user.rol === "DOCENTE"
    ? [{ href: "/docente", label: "Inicio" }, { href: "/docente/materias", label: "Materias" }, { href: "/docente/asistencias", label: "Asistencias" }, { href: "/docente/calificaciones", label: "Calificaciones" }, { href: "/docente/tareas", label: "Tareas" }, { href: "/chat", label: "Chat" }]
    : user.rol === "ADMIN"
      ? [{ href: "/admin", label: "Inicio" }, { href: "/admin/usuarios", label: "Usuarios" }, { href: "/admin/academico", label: "Gestión académica" }, { href: "/chat", label: "Chat" }]
      : [{ href: "/alumno", label: "Inicio" }, { href: "/alumno/materias", label: "Materias" }, { href: "/alumno/asistencias", label: "Asistencias" }, { href: "/alumno/calificaciones", label: "Calificaciones" }, { href: "/alumno/tareas", label: "Tareas" }, { href: "/chat", label: "Chat" }];

  return <AcademicLayout title="Chat" description="Conversá en tiempo real con tu comunidad educativa." usuario={user} links={links}>
    <div className={styles.layout}>
    <aside className={styles.listPanel}>
      <header className={styles.listHeader}><div className={styles.profile}><ChatAvatar key={`${user.foto || ""}-${user.username}`} src={user.foto} label={nombreCompletoUsuario || user.username} /><div><strong>{nombreCompletoUsuario || user.username}</strong><small>Mensajes de tu comunidad</small></div></div><div className={styles.listTitle}><h2>Conversaciones</h2><button type="button" onClick={() => { setCreating(true); setError(""); }} aria-label="Nuevo chat" title="Crear conversación">＋</button></div><label className={styles.search}>⌕<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar conversación" /></label></header>
      <div className={styles.chatList}>{filtered.map((chat, index) => <motion.button key={chat.id} onClick={() => selectChat(chat)} className={`${styles.chatRow} ${active?.id === chat.id ? styles.selected : ""}`} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} whileHover={{ x: 3 }} whileTap={{ scale: 0.99 }} transition={{ duration: 0.22, delay: Math.min(index * 0.035, 0.2), ease: "easeOut" }}><ChatAvatar key={`${chat.foto || ""}-${chat.nombre}`} src={chat.foto} label={chat.nombre || "Conversación"} /><span className={styles.chatSummary}><strong>{chat.nombre || "Conversación"}</strong><small>{chat.es_grupo ? (chat.ultimo_mensaje?.contenido || "Grupo de EducaLink") : [chat.contacto_usuario && `@${chat.contacto_usuario}`, chat.contacto_rol].filter(Boolean).join(" · ") || chat.ultimo_mensaje?.contenido || "Chat individual"}</small></span><time>{chat.ultimo_mensaje?.fecha_envio ? new Date(chat.ultimo_mensaje.fecha_envio).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" }) : ""}</time></motion.button>)}{loadingChats ? <LoadingSpinner label="Cargando conversaciones…" /> : !filtered.length && <p className={styles.emptyList}>Todavía no hay conversaciones. Creá un chat para empezar.</p>}</div>
    </aside>
    <section className={styles.conversation}>
      {active ? <><header className={styles.conversationHeader}><button className={styles.mobileBack} type="button" onClick={() => { socket?.emit("leave_chat", active.id); setActive(null); setMessages([]); }} aria-label="Volver a conversaciones">←</button><ChatAvatar key={`${active.foto || ""}-${active.nombre}`} src={active.foto} label={active.nombre || "Conversación"} /><div><strong>{active.nombre}</strong><small><i className={conectado ? styles.online : ""} /> {typingUser ? `${typingUser} está escribiendo…` : conectado ? "Conectado" : "Reconectando…"}</small></div>{active.es_grupo && <><button type="button" onClick={addParticipant} aria-label="Agregar participante" title="Agregar participante">＋</button><button type="button" onClick={leaveGroup} aria-label="Salir del grupo" title="Salir del grupo">⎋</button></>}<button onClick={loadChats} aria-label="Actualizar chats">↻</button></header><div className={styles.messageArea}>{messages.map((message) => { const own = Number(message.usuario_id) === Number(user.id_usuario); const editing = Number(editingMessageId) === Number(message.id); return <article key={message.id} className={`${styles.message} ${own ? styles.own : ""}`}><strong>{own ? "Vos" : message.remitente_nombre || "Usuario"}</strong>{editing ? <form className={styles.editForm} onSubmit={(event) => saveMessage(event, message)}><textarea autoFocus value={editingContent} onChange={(event) => setEditingContent(event.target.value)} maxLength={4000} rows={2} /><div><button type="button" onClick={() => { setEditingMessageId(null); setEditingContent(""); }}>Cancelar</button><button type="submit" disabled={!editingContent.trim() || savingMessage}>{savingMessage ? <LoadingSpinner inline label="Guardando…" /> : "Guardar"}</button></div></form> : <><p>{message.contenido}</p><div className={styles.messageMeta}><time>{new Date(message.fecha_envio).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}{message.editado ? " · editado" : ""}</time>{own && <span className={styles.messageActions}><button type="button" onClick={() => beginEdit(message)}>Editar</button><button type="button" onClick={() => deleteMessage(message)}>Eliminar</button></span>}</div></>}</article>; })}<div ref={endRef} />{!messages.length && <p className={styles.emptyConversation}>Todavía no hay mensajes. ¡Mandá el primero!</p>}</div><form className={styles.composer} onSubmit={sendMessage}><input value={draft} onChange={handleDraftChange} placeholder="Escribí un mensaje…" maxLength={4000} /><button disabled={!conectado || !draft.trim()}>Enviar <span>↑</span></button></form></> : <div className={styles.welcome}><div className={styles.welcomeIcon}>✉</div><h2>Tu comunidad, más cerca</h2><p>Elegí una conversación para ver los mensajes o iniciá un chat con alguien de EducaLink.</p><button onClick={() => setCreating(true)}>＋ Nuevo chat</button></div>}
      {error && <div className={styles.toast} role="alert">{error}<button onClick={() => setError("")}>×</button></div>}
    </section>
      {creating && <div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) setCreating(false); }}><form className={styles.modal} onSubmit={createType === "direct" ? createChat : createGroup}><button type="button" className={styles.close} onClick={() => setCreating(false)}>×</button><span className={styles.modalIcon}>{createType === "direct" ? "✉" : "◉"}</span><h2>{createType === "direct" ? "Nuevo chat" : "Nuevo grupo"}</h2><div className={styles.modeSwitch}><button type="button" className={createType === "direct" ? styles.modeActive : ""} onClick={() => { setCreateType("direct"); setError(""); }}>Individual</button><button type="button" className={createType === "group" ? styles.modeActive : ""} onClick={() => { setCreateType("group"); setError(""); }}>Grupal</button></div>{createType === "direct" ? <><p>Ingresá el correo de la persona con quien querés conversar.</p><label>Correo electrónico<input autoFocus type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="alguien@pioix.edu.ar" /></label></> : <><p>Creá una conversación para tu equipo o grupo de clase.</p><label>Nombre del grupo<input autoFocus required maxLength={100} value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="Ej.: Grupo de estudio" /></label><label className={styles.secondLabel}>Correos de participantes<input required value={groupEmails} onChange={(event) => setGroupEmails(event.target.value)} placeholder="alumno1@pioix.edu.ar, alumno2@pioix.edu.ar" /><small>Escribí al menos dos correos activos, separados por coma, espacio o punto y coma.</small><small className={styles.participantFormat}>Formato: <code>alumno1@pioix.edu.ar, alumno2@pioix.edu.ar</code></small></label></>}{error && <small className={styles.formError}>{error}</small>}<button className={styles.createButton}>{createType === "direct" ? "Iniciar conversación" : "Crear grupo"}</button></form></div>}
    </div>
  </AcademicLayout>;
}
