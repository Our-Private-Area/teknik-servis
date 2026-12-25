import React, { useState, useEffect, useRef } from 'react';
import {
  MessageCircle,
  X,
  Send,
  Minimize2,
  Sparkles,
  CheckCheck,
  Trash2,
  Eraser,
  MessageSquarePlus,
  AlertTriangle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Tenant } from '../../types';
import { ChatMessage, Conversation } from '../../types/chat';
import {
  getOrCreateCustomerConversation,
  sendChatMessage,
  subscribeToMessages,
  markConversationAsRead,
  deleteChatMessage,
  clearConversationMessages,
  deleteConversation,
  formatChatDate,
  formatChatDateTime,
  parseChatDate,
} from '../../services/chatService';
import {
  isChatSoundEnabled,
  setChatSoundEnabled,
  subscribeChatSoundPreference,
  playChatNotificationSound,
  playChimeSound,
  unlockChatAudio,
} from '../../utils/soundNotification';
import {
  PresenceRecord,
  formatPresenceStatus,
  getCustomerPresenceId,
  getTenantPresenceId,
  startPresenceHeartbeat,
  subscribeToPresence,
} from '../../services/presenceService';
import './ChatWidget.css';

interface ChatWidgetProps {
  tenant: Tenant;
}

type PendingAction = 'clear' | 'delete' | 'new' | null;

function generateSessionId(): string {
  return 'sess_' + Math.random().toString(36).substring(2, 9) + Date.now().toString(36);
}

export default function ChatWidget({ tenant }: ChatWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [isInitialized, setIsInitialized] = useState(false);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [chatStartedAt, setChatStartedAt] = useState<string>(() => new Date().toISOString());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    isChatSoundEnabled('customer')
  );
  const [tenantPresence, setTenantPresence] = useState<PresenceRecord | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isOpenRef = useRef<boolean>(isOpen);
  const prevReplyCountRef = useRef<number | null>(null);
  isOpenRef.current = isOpen;

  const primaryColor = tenant.theme?.primaryColor || '#0071e3';

  // İşletmenin çevrimiçi / son görülme durumunu dinle
  useEffect(() => {
    if (!tenant?.id) return;
    return subscribeToPresence(getTenantPresenceId(tenant.id), setTenantPresence);
  }, [tenant?.id]);

  // Müşteri sohbeti başlattığında kendi çevrimiçi sinyalini yayınla
  useEffect(() => {
    if (!sessionId || !isInitialized) return;
    return startPresenceHeartbeat(getCustomerPresenceId(sessionId));
  }, [sessionId, isInitialized]);

  const tenantStatus = formatPresenceStatus(tenantPresence);

  // Ses tercihini sekmeler arası senkron tut
  useEffect(() => {
    return subscribeChatSoundPreference('customer', (enabled) => {
      setSoundEnabled(enabled);
    });
  }, []);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setChatSoundEnabled('customer', next);
    setSoundEnabled(next);
    if (next) {
      playChimeSound();
      toast.success('Sohbet bildirim sesi açıldı.');
    } else {
      toast('Sohbet bildirim sesi kapatıldı.', { icon: '🔇' });
    }
  };

  // 1. Session ve Yerel Bilgileri Yükle
  useEffect(() => {
    const sessionKey = `tp_chat_session_${tenant.id}`;
    let sid = localStorage.getItem(sessionKey);
    if (!sid) {
      sid = generateSessionId();
      localStorage.setItem(sessionKey, sid);
    }
    setSessionId(sid);

    const savedName = localStorage.getItem(`tp_chat_name_${tenant.id}`);
    const savedPhone = localStorage.getItem(`tp_chat_phone_${tenant.id}`);
    if (savedName) {
      setCustomerName(savedName);
      if (savedPhone) setCustomerPhone(savedPhone);
      // Daha önceden konuşma başlatılmışsa direkt hazırla
      initConversation(sid, savedName, savedPhone || undefined);
    }
  }, [tenant.id]);

  // Konuşma odasını bağla
  const initConversation = async (sid: string, name: string, phone?: string) => {
    try {
      const conv = await getOrCreateCustomerConversation(tenant.id, tenant.name, {
        sessionId: sid,
        name: name.trim(),
        phone: phone ? phone.trim() : undefined,
      });
      setConversation(conv);
      setIsInitialized(true);
      setChatStartedAt(conv.createdAt || new Date().toISOString());
      if (conv.unreadCountCustomer > 0) {
        setUnreadCount(conv.unreadCountCustomer);
      }
    } catch (err) {
      console.warn('Chat init error:', err);
    }
  };

  // 2. Canlı Mesajları Dinle (onSnapshot) ve işletmeden yeni cevap geldiğinde bildirim sesi çal
  useEffect(() => {
    if (!conversation?.id) {
      prevReplyCountRef.current = null;
      return;
    }
    prevReplyCountRef.current = null;

    const unsubscribe = subscribeToMessages(conversation.id, (newMsgs) => {
      const businessReplies = newMsgs.filter((m) => m.senderType !== 'customer');
      const replyCount = businessReplies.length;

      if (prevReplyCountRef.current !== null && replyCount > prevReplyCountRef.current) {
        const latestReply = businessReplies[businessReplies.length - 1];
        const latestMs = parseChatDate(latestReply?.createdAt)?.getTime() || 0;
        // Yalnızca yeni gelen canlı yanıtlar için ses çal (eski geçmiş yüklemesinde çalma)
        if (!latestMs || Date.now() - latestMs < 45000) {
          playChatNotificationSound('customer');
        }
      }
      prevReplyCountRef.current = replyCount;

      setMessages(newMsgs);

      if (!isOpenRef.current) {
        const tenantMsgs = businessReplies.filter((m) => !m.isRead);
        setUnreadCount(tenantMsgs.length);
      } else {
        markConversationAsRead(conversation.id, 'customer');
      }
    });

    // İşletme tarafından sohbet silinirse widget state'ini temizle
    const handleExternalDelete = (e: any) => {
      const data = e?.detail;
      if (data?.type === 'CONV_DELETED' && data?.conversationId === conversation.id) {
        setConversation(null);
        setMessages([]);
      }
    };
    window.addEventListener('tp_live_chat_event', handleExternalDelete);

    return () => {
      unsubscribe();
      window.removeEventListener('tp_live_chat_event', handleExternalDelete);
    };
  }, [conversation?.id]);

  // Chat açıldığında okundu işaretle
  useEffect(() => {
    if (isOpen && conversation?.id) {
      setUnreadCount(0);
      markConversationAsRead(conversation.id, 'customer');
    }
  }, [isOpen, conversation?.id]);

  // Yeni mesaj geldiğinde alta kaydır
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // İlk Başlangıç Formu Gönderimi
  const handleStartChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) return;
    unlockChatAudio();

    const activeSid = sessionId || generateSessionId();
    if (!sessionId) {
      setSessionId(activeSid);
      localStorage.setItem(`tp_chat_session_${tenant.id}`, activeSid);
    }

    localStorage.setItem(`tp_chat_name_${tenant.id}`, customerName.trim());
    if (customerPhone.trim()) {
      localStorage.setItem(`tp_chat_phone_${tenant.id}`, customerPhone.trim());
    } else {
      localStorage.removeItem(`tp_chat_phone_${tenant.id}`);
    }

    await initConversation(activeSid, customerName, customerPhone);
  };

  // Mesaj Gönder
  const handleSendMessage = async (customText?: string) => {
    const textToSend = (customText || inputText).trim();
    if (!textToSend || isSending) return;
    unlockChatAudio();

    setIsSending(true);
    if (!customText) setInputText('');

    try {
      let activeConv = conversation;
      if (!activeConv) {
        const activeSid = sessionId || generateSessionId();
        if (!sessionId) {
          setSessionId(activeSid);
          localStorage.setItem(`tp_chat_session_${tenant.id}`, activeSid);
        }
        activeConv = await getOrCreateCustomerConversation(tenant.id, tenant.name, {
          sessionId: activeSid,
          name: customerName || 'Ziyaretçi',
          phone: customerPhone || undefined,
        });
        setConversation(activeConv);
        setIsInitialized(true);
      }

      await sendChatMessage({
        conversationId: activeConv.id,
        tenantId: tenant.id,
        senderType: 'customer',
        senderId: sessionId,
        senderName: customerName || 'Ziyaretçi',
        text: textToSend,
      });
    } catch (err) {
      console.error('Mesaj gönderilemedi:', err);
      toast.error('Mesaj gönderilemedi.');
    } finally {
      setIsSending(false);
    }
  };

  // Tek mesaj sil
  const handleDeleteSingleMessage = async (msgId: string) => {
    if (!conversation?.id) return;
    try {
      await deleteChatMessage(conversation.id, msgId);
      toast.success('Mesaj silindi.');
    } catch {
      toast.error('Mesaj silinemedi.');
    }
  };

  // Onaylanan sohbet işlemini yürüt (Temizle / Sohbeti Sil / Yeni Sohbet)
  const handleConfirmAction = async () => {
    if (!pendingAction || isActionLoading) return;
    setIsActionLoading(true);

    try {
      if (pendingAction === 'clear') {
        if (conversation?.id) {
          await clearConversationMessages(conversation.id);
        }
        setMessages([]);
        toast.success('Sohbet mesajları temizlendi.');
      } else if (pendingAction === 'delete') {
        if (conversation?.id) {
          await deleteConversation(conversation.id);
        }
        const newSid = generateSessionId();
        localStorage.setItem(`tp_chat_session_${tenant.id}`, newSid);
        localStorage.removeItem(`tp_chat_name_${tenant.id}`);
        localStorage.removeItem(`tp_chat_phone_${tenant.id}`);

        setSessionId(newSid);
        setConversation(null);
        setMessages([]);
        setCustomerName('');
        setCustomerPhone('');
        setInputText('');
        setUnreadCount(0);
        setIsInitialized(false);
        setChatStartedAt(new Date().toISOString());
        toast.success('Sohbet silindi.');
      } else if (pendingAction === 'new') {
        const newSid = generateSessionId();
        localStorage.setItem(`tp_chat_session_${tenant.id}`, newSid);
        setSessionId(newSid);
        setConversation(null);
        setMessages([]);
        setInputText('');
        setUnreadCount(0);
        setChatStartedAt(new Date().toISOString());
        toast.success('Yeni sohbet başlatıldı.');
      }
    } catch (err) {
      console.error('Chat action error:', err);
      toast.error('İşlem gerçekleştirilemedi.');
    } finally {
      setIsActionLoading(false);
      setPendingAction(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const quickQuestions = [
    'Ekran / batarya değişimi fiyatı alabilir miyim?',
    'Cihazımı ne zaman teslim alabilirim?',
    'Servis adresiniz ve mesai saatleriniz nedir?',
  ];

  const confirmCopy: Record<Exclude<PendingAction, null>, { title: string; confirmLabel: string; danger?: boolean }> = {
    clear: {
      title: 'Bu sohbetteki tüm mesajlar temizlensin mi?',
      confirmLabel: 'Temizle',
      danger: true,
    },
    delete: {
      title: 'Bu sohbet ve tüm mesajları kalıcı olarak silinsin mi?',
      confirmLabel: 'Sohbeti Sil',
      danger: true,
    },
    new: {
      title: 'Mevcut sohbeti kapatıp yeni bir sohbet başlatılsın mı?',
      confirmLabel: 'Yeni Sohbet',
      danger: false,
    },
  };

  return (
    <div
      className="tp-chat-widget-root"
      style={{ '--chat-primary': primaryColor } as React.CSSProperties}
    >
      {/* Floating Trigger Button */}
      {!isOpen && (
        <button
          type="button"
          className="tp-chat-trigger"
          onClick={() => {
            unlockChatAudio();
            setIsOpen(true);
          }}
          aria-label="Canlı Destek Başlat"
        >
          <MessageCircle size={20} />
          <span>Canlı Destek</span>
          {unreadCount > 0 && <span className="tp-chat-trigger__badge">{unreadCount}</span>}
        </button>
      )}

      {/* Chat Window */}
      {isOpen && (
        <div className="tp-chat-window">
          {/* Header */}
          <div className="tp-chat-header">
            <div className="tp-chat-header__info">
              <div className="tp-chat-header__avatar">
                {tenant.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <h3 className="tp-chat-header__title">
                  <span>{tenant.brandName || tenant.name}</span>
                </h3>
                <div className="tp-chat-header__status">
                  <span
                    className="tp-chat-header__status-dot"
                    style={
                      tenantStatus.isOnline
                        ? undefined
                        : { background: '#94a3b8', boxShadow: 'none' }
                    }
                  />
                  <span>{tenantStatus.label}</span>
                </div>
              </div>
            </div>

            <div className="tp-chat-header__actions">
              <button
                type="button"
                className={`tp-chat-header__sound-btn ${
                  soundEnabled ? 'tp-chat-header__sound-btn--on' : 'tp-chat-header__sound-btn--off'
                }`}
                onClick={handleToggleSound}
                title={
                  soundEnabled
                    ? 'Bildirim sesi açık (Kapatmak için tıklayın)'
                    : 'Bildirim sesi kapalı (Açmak için tıklayın)'
                }
                aria-label={soundEnabled ? 'Bildirim sesini kapat' : 'Bildirim sesini aç'}
              >
                {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                <span>{soundEnabled ? 'Ses' : 'Sessiz'}</span>
              </button>
              <button
                type="button"
                className="tp-chat-header__btn"
                onClick={() => setIsOpen(false)}
                title="Simge Durumuna Küçült"
              >
                <Minimize2 size={16} />
              </button>
              <button
                type="button"
                className="tp-chat-header__btn"
                onClick={() => setIsOpen(false)}
                title="Kapat"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Sohbet Araç Çubuğu: Yeni Sohbet / Mesajları Temizle / Sohbeti Sil */}
          {isInitialized && (
            <div className="tp-chat-toolbar">
              <button
                type="button"
                className="tp-chat-toolbar__btn tp-chat-toolbar__btn--new"
                onClick={() => setPendingAction('new')}
                title="Yeni bir sohbet oturumu başlat"
              >
                <MessageSquarePlus size={13} />
                <span>Yeni Sohbet</span>
              </button>

              <div className="tp-chat-toolbar__right">
                <button
                  type="button"
                  className="tp-chat-toolbar__btn"
                  onClick={() => setPendingAction('clear')}
                  disabled={messages.length === 0}
                  title="Bu sohbetteki tüm mesajları temizle"
                >
                  <Eraser size={13} />
                  <span>Temizle</span>
                </button>
                <button
                  type="button"
                  className="tp-chat-toolbar__btn tp-chat-toolbar__btn--danger"
                  onClick={() => setPendingAction('delete')}
                  title="Mevcut sohbeti kalıcı olarak sil"
                >
                  <Trash2 size={13} />
                  <span>Sohbeti Sil</span>
                </button>
              </div>
            </div>
          )}

          {/* Onay Çubuğu */}
          {pendingAction && (
            <div className="tp-chat-confirm-bar">
              <div className="tp-chat-confirm-bar__text">
                <AlertTriangle size={14} color={confirmCopy[pendingAction].danger ? '#f87171' : '#38bdf8'} />
                <span>{confirmCopy[pendingAction].title}</span>
              </div>
              <div className="tp-chat-confirm-bar__actions">
                <button
                  type="button"
                  className="tp-chat-confirm-btn tp-chat-confirm-btn--cancel"
                  onClick={() => setPendingAction(null)}
                  disabled={isActionLoading}
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  className={`tp-chat-confirm-btn ${
                    confirmCopy[pendingAction].danger
                      ? 'tp-chat-confirm-btn--danger'
                      : 'tp-chat-confirm-btn--primary'
                  }`}
                  onClick={handleConfirmAction}
                  disabled={isActionLoading}
                >
                  {isActionLoading ? 'İşleniyor...' : confirmCopy[pendingAction].confirmLabel}
                </button>
              </div>
            </div>
          )}

          {/* Chat Body */}
          <div className="tp-chat-body">
            {!isInitialized ? (
              /* Ziyaretçi Karşılama ve Bilgi Formu */
              <div className="tp-chat-welcome">
                <Sparkles size={24} color={primaryColor} style={{ marginBottom: 6 }} />
                <h4>{tenant.brandName || tenant.name} Canlı Destek</h4>
                <p style={{ margin: 0 }}>
                  Teknik servis ekibimizle anında yazışmak için lütfen adınızı belirtin.
                </p>

                <form onSubmit={handleStartChat} className="tp-chat-init-form">
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      className="tp-chat-init-input"
                      placeholder="Adınız ve Soyadınız *"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      required
                      autoFocus
                    />
                  </div>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="tel"
                      className="tp-chat-init-input"
                      placeholder="Telefon Numaranız (İsteğe bağlı)"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="tp-chat-init-btn">
                    Sohbete Başla
                  </button>
                </form>
              </div>
            ) : (
              /* Canlı Mesaj Listesi */
              <>
                {/* İlk karşılama mesajı */}
                <div className="tp-chat-msg-row tp-chat-msg-row--tenant">
                  <div className="tp-chat-msg-bubble">
                    Merhaba <strong>{customerName}</strong>! {tenant.brandName || tenant.name} servisine hoş geldiniz. Size nasıl yardımcı olabiliriz?
                  </div>
                  <div className="tp-chat-msg-meta">
                    <span>{tenant.brandName || tenant.name}</span>
                    {chatStartedAt && (
                      <>
                        <span>•</span>
                        <span>{formatChatDateTime(chatStartedAt)}</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Hızlı soru önerileri (Henüz mesaj az ise) */}
                {messages.length < 2 && (
                  <div className="tp-chat-chips">
                    {quickQuestions.map((q, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className="tp-chat-chip"
                        onClick={() => handleSendMessage(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}

                {/* Gerçek zamanlı mesajlar */}
                {messages.map((msg, index) => {
                  const isMe = msg.senderType === 'customer';
                  const currentDateLabel = formatChatDate(msg.createdAt);
                  const prevDateLabel = index > 0 ? formatChatDate(messages[index - 1].createdAt) : '';
                  const showDateDivider = currentDateLabel && currentDateLabel !== prevDateLabel;
                  const dateTimeFormatted = formatChatDateTime(msg.createdAt);

                  return (
                    <React.Fragment key={msg.id}>
                      {showDateDivider && (
                        <div className="tp-chat-date-divider">
                          <span>{currentDateLabel}</span>
                        </div>
                      )}
                      <div
                        className={`tp-chat-msg-row ${
                          isMe ? 'tp-chat-msg-row--customer' : 'tp-chat-msg-row--tenant'
                        }`}
                      >
                        <div className="tp-chat-msg-bubble-wrap">
                          {isMe && (
                            <button
                              type="button"
                              className="tp-chat-msg-delete-btn"
                              onClick={() => handleDeleteSingleMessage(msg.id)}
                              title="Mesajı Sil"
                              aria-label="Mesajı Sil"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                          <div className="tp-chat-msg-bubble">{msg.text}</div>
                        </div>
                        <div className="tp-chat-msg-meta">
                          <span>{dateTimeFormatted}</span>
                          {isMe && <CheckCheck size={12} color="rgba(255,255,255,0.7)" />}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}

                <div ref={messagesEndRef} />
              </>
            )}
          </div>

          {/* Footer Input Bar */}
          {isInitialized && (
            <div className="tp-chat-footer">
              <input
                type="text"
                className="tp-chat-input"
                placeholder="Mesajınızı yazın... (Enter)"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isSending}
              />
              <button
                type="button"
                className="tp-chat-send-btn"
                onClick={() => handleSendMessage()}
                disabled={!inputText.trim() || isSending}
                title="Gönder"
              >
                <Send size={16} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
