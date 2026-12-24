import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageSquare,
  Search,
  Send,
  Headphones,
  Users,
  CheckCheck,
  PlusCircle,
  ExternalLink,
  Phone,
  Sparkles,
  Building2,
  ArrowLeft,
  Trash2,
  Eraser,
  AlertTriangle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useTenantStore } from '../../../store/tenantStore';
import { useAuthStore } from '../../../store/authStore';
import { Conversation, ChatMessage } from '../../../types/chat';
import {
  subscribeToTenantConversations,
  subscribeToMessages,
  sendChatMessage,
  markConversationAsRead,
  getOrCreateTenantAdminSupportConversation,
  deleteChatMessage,
  clearConversationMessages,
  deleteConversation,
  formatChatDate,
  formatChatDateTime,
} from '../../../services/chatService';
import {
  isChatSoundEnabled,
  setChatSoundEnabled,
  subscribeChatSoundPreference,
  playChimeSound,
} from '../../../utils/soundNotification';
import toast from 'react-hot-toast';
import './MessagesPage.css';

type AdminChatAction = 'clear' | 'delete' | null;

export default function MessagesPage() {
  const { currentTenant, tenants, setCurrentTenant } = useTenantStore();
  const { currentUser } = useAuthStore();

  const [activeTab, setActiveTab] = useState<'customers' | 'support'>('customers');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [supportConv, setSupportConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  // Mobil & Tablet görünüm durumu: 'list' (sohbet listesi) veya 'chat' (aktif mesajlaşma penceresi)
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');
  const [pendingAction, setPendingAction] = useState<AdminChatAction>(null);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [chatSoundEnabled, setChatSoundEnabledState] = useState(() =>
    isChatSoundEnabled('tenant')
  );

  useEffect(() => {
    return subscribeChatSoundPreference('tenant', (enabled) => {
      setChatSoundEnabledState(enabled);
    });
  }, []);

  const handleToggleChatSound = () => {
    const next = !chatSoundEnabled;
    setChatSoundEnabled('tenant', next);
    setChatSoundEnabledState(next);
    if (next) {
      playChimeSound();
      toast.success('Mesaj bildirim sesi açıldı.');
    } else {
      toast('Mesaj bildirim sesi kapatıldı.', { icon: '🔇' });
    }
  };

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // 1. İşletmenin platform destek kanalını garantiye al
  useEffect(() => {
    if (!currentTenant?.id) return;
    getOrCreateTenantAdminSupportConversation(currentTenant.id, currentTenant.brandName || currentTenant.name).then((conv) => {
      setSupportConv(conv);
    });
  }, [currentTenant?.id, currentTenant?.brandName, currentTenant?.name]);

  // 2. İşletmenin tüm konuşma odalarını canlı dinle
  useEffect(() => {
    if (!currentTenant?.id) return;

    const unsubscribe = subscribeToTenantConversations(currentTenant.id, (list) => {
      setConversations(list);

      // Destek odasını da canlı güncelle
      const foundSupport = list.find((c) => c.type === 'tenant_superadmin');
      if (foundSupport) {
        setSupportConv(foundSupport);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [currentTenant?.id]);

  // Müşteri konuşmalarını filtrele
  const customerConversations = useMemo(() => {
    return conversations.filter((c) => c.type === 'customer_tenant');
  }, [conversations]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return customerConversations;
    return customerConversations.filter((c) => {
      const nameMatch = c.customer?.name?.toLowerCase().includes(q);
      const phoneMatch = c.customer?.phone?.includes(q);
      const msgMatch = c.lastMessage?.toLowerCase().includes(q);
      return nameMatch || phoneMatch || msgMatch;
    });
  }, [customerConversations, searchQuery]);

  // Masaüstünde ilk müşteriyi otomatik seç (veya seçili silindiyse sıradakine geç)
  useEffect(() => {
    if (selectedCustomerId && !customerConversations.some((c) => c.id === selectedCustomerId)) {
      setSelectedCustomerId(customerConversations[0]?.id || null);
      return;
    }
    if (!selectedCustomerId && customerConversations.length > 0 && window.innerWidth >= 992) {
      setSelectedCustomerId(customerConversations[0].id);
    }
  }, [customerConversations, selectedCustomerId]);

  // 3. Aktif seçili konuşmayı SEKME BAZLI olarak KESİN olarak belirle (Asla birbirine karışamaz!)
  const activeConversation: Conversation | null = useMemo(() => {
    if (activeTab === 'support') {
      return (
        supportConv || {
          id: `conv_support_${currentTenant.id}`,
          type: 'tenant_superadmin',
          tenantId: currentTenant.id,
          tenantName: currentTenant.brandName || currentTenant.name,
          lastMessage: 'TeknikPro platform desteğine hoş geldiniz.',
          lastMessageAt: new Date().toISOString(),
          lastSenderType: 'superadmin',
          unreadCountTenant: 0,
          unreadCountCustomer: 0,
          unreadCountSuperAdmin: 0,
          status: 'active',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }
      );
    }

    if (selectedCustomerId) {
      return customerConversations.find((c) => c.id === selectedCustomerId) || null;
    }
    return customerConversations[0] || null;
  }, [activeTab, supportConv, currentTenant.id, currentTenant.brandName, currentTenant.name, selectedCustomerId, customerConversations]);

  // Konuşma veya sekme değişince onay çubuğunu kapat
  useEffect(() => {
    setPendingAction(null);
  }, [activeConversation?.id, activeTab]);

  // 4. Aktif konuşmanın mesajlarını canlı dinle
  useEffect(() => {
    if (!activeConversation?.id) {
      setMessages([]);
      return;
    }

    // Okundu olarak işaretle
    markConversationAsRead(activeConversation.id, 'tenant');

    const unsubscribe = subscribeToMessages(activeConversation.id, (newMsgs) => {
      setMessages(newMsgs);
    });

    return () => {
      unsubscribe();
    };
  }, [activeConversation?.id]);

  // Mesajlar değiştikçe en alta kaydır
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Mesaj Gönder
  const handleSendMessage = async (textOverride?: string) => {
    const textToSend = (textOverride || inputText).trim();
    if (!textToSend || !activeConversation || isSending) return;

    setIsSending(true);
    if (!textOverride) setInputText('');

    try {
      await sendChatMessage({
        conversationId: activeConversation.id,
        tenantId: currentTenant.id,
        senderType: 'tenant',
        senderId: currentUser?.id || 'tenant_admin',
        senderName: currentTenant.brandName || currentTenant.name,
        text: textToSend,
        isSupportChannel: activeTab === 'support',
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
    if (!activeConversation?.id) return;
    try {
      await deleteChatMessage(activeConversation.id, msgId);
      toast.success('Mesaj silindi.');
    } catch {
      toast.error('Mesaj silinemedi.');
    }
  };

  // Mesajları temizle veya sohbeti sil
  const handleConfirmAction = async () => {
    if (!pendingAction || !activeConversation?.id || isActionLoading) return;
    setIsActionLoading(true);

    try {
      if (pendingAction === 'clear') {
        await clearConversationMessages(activeConversation.id);
        setMessages([]);
        toast.success('Sohbet mesajları temizlendi.');
      } else if (pendingAction === 'delete' && activeConversation.type === 'customer_tenant') {
        const deletedId = activeConversation.id;
        await deleteConversation(deletedId);
        setMessages([]);
        setSelectedCustomerId((prev) => (prev === deletedId ? null : prev));
        if (window.innerWidth < 992) {
          setMobileView('list');
        }
        toast.success('Sohbet kalıcı olarak silindi.');
      }
    } catch (err) {
      console.error('Admin chat action error:', err);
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

  const totalUnreadCustomers = customerConversations.reduce(
    (acc, curr) => acc + (curr.unreadCountTenant || 0),
    0
  );

  const unreadSupportCount = supportConv?.unreadCountTenant || 0;

  const quickReplies = [
    'Cihazınızı servisimize getirebilirsiniz, ücretsiz arıza tespiti yapalım.',
    'Parça stok durumunu kontrol edip size en kısa sürede fiyat bilgisi ileteceğiz.',
    'Cihazınızın onarımı tamamlandığında SMS ve sistem üzerinden bilgilendirileceksiniz.',
    'İşlem ortalama 1-2 iş günü içerisinde tamamlanmaktadır.',
  ];

  return (
    <div className={`tp-messages-page tp-messages-page--view-${mobileView}`}>
      {/* Sol Sütun: Konuşmalar Listesi */}
      <aside className="tp-messages-sidebar">
        <div className="tp-messages-sidebar__header">
          <div className="tp-messages-sidebar__title-row">
            <h2 className="tp-messages-sidebar__title">
              <MessageSquare size={18} color="var(--accent-primary, #3b82f6)" />
              <span>Canlı Mesajlar</span>
            </h2>
            <button
              type="button"
              onClick={handleToggleChatSound}
              title={
                chatSoundEnabled
                  ? 'Bildirim sesi açık (Kapat)'
                  : 'Bildirim sesi kapalı (Aç)'
              }
              aria-label={chatSoundEnabled ? 'Bildirim sesini kapat' : 'Bildirim sesini aç'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 9px',
                borderRadius: 8,
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                background: chatSoundEnabled
                  ? 'rgba(34, 197, 94, 0.14)'
                  : 'rgba(255, 255, 255, 0.06)',
                color: chatSoundEnabled ? '#4ade80' : '#94a3b8',
                border: chatSoundEnabled
                  ? '1px solid rgba(34, 197, 94, 0.3)'
                  : '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              {chatSoundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              <span>{chatSoundEnabled ? 'Ses Açık' : 'Ses Kapalı'}</span>
            </button>
          </div>

          {/* Aktif İşletme Göstergesi & Hızlı Seçici */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 10px', background: 'rgba(255, 255, 255, 0.05)', borderRadius: 8, fontSize: 12 }}>
            <span style={{ color: 'var(--text-muted, #94a3b8)', fontSize: 11, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
              <Building2 size={12} color="var(--accent-primary, #3b82f6)" />
              İşletme:
            </span>
            <select
              value={currentTenant.id}
              onChange={(e) => {
                const found = tenants.find((t) => t.id === e.target.value);
                if (found) setCurrentTenant(found);
              }}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'white',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
                outline: 'none',
                maxWidth: '180px',
              }}
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id} style={{ background: '#0f172a', color: 'white' }}>
                  {t.brandName || t.name}
                </option>
              ))}
            </select>
          </div>

          {/* Sekmeler: Müşteriler vs TeknikPro Destek */}
          <div className="tp-messages-tabs">
            <button
              type="button"
              className={`tp-messages-tab ${activeTab === 'customers' ? 'tp-messages-tab--active' : ''}`}
              onClick={() => {
                setActiveTab('customers');
                if (window.innerWidth < 992) {
                  setMobileView('list');
                }
              }}
            >
              <Users size={14} />
              <span>Müşteriler</span>
              {totalUnreadCustomers > 0 && (
                <span className="tp-messages-tab__badge">{totalUnreadCustomers}</span>
              )}
            </button>

            <button
              type="button"
              className={`tp-messages-tab ${activeTab === 'support' ? 'tp-messages-tab--active' : ''}`}
              onClick={() => {
                setActiveTab('support');
                if (window.innerWidth < 992) {
                  setMobileView('chat');
                }
              }}
            >
              <Headphones size={14} />
              <span>TeknikPro Destek</span>
              {unreadSupportCount > 0 && (
                <span className="tp-messages-tab__badge">{unreadSupportCount}</span>
              )}
            </button>
          </div>

          {/* Arama Alanı (Sadece müşteri sekmesinde) */}
          {activeTab === 'customers' && (
            <div className="tp-messages-search">
              <Search size={14} />
              <input
                type="text"
                placeholder="Müşteri adı, tel veya mesaj ara..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          )}
        </div>

        {/* Konuşma Kartları */}
        <div className="tp-conv-list">
          {activeTab === 'customers' ? (
            filteredCustomers.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted, #64748b)', fontSize: 13 }}>
                Henüz müşteri mesajı bulunmuyor. Web sayfanızdaki Canlı Destek butonundan müşteriler yazdıkça buraya anlık düşer.
              </div>
            ) : (
              filteredCustomers.map((conv) => {
                const isSelected = activeConversation?.id === conv.id;
                const dateTimeStr = formatChatDateTime(conv.lastMessageAt || conv.createdAt);

                return (
                  <div
                    key={conv.id}
                    className={`tp-conv-item ${isSelected ? 'tp-conv-item--active' : ''}`}
                    onClick={() => {
                      setSelectedCustomerId(conv.id);
                      setMobileView('chat');
                    }}
                  >
                    <div className="tp-conv-item__avatar">
                      {conv.customer?.name?.charAt(0).toUpperCase() || 'M'}
                    </div>
                    <div className="tp-conv-item__content">
                      <div className="tp-conv-item__top">
                        <span className="tp-conv-item__name">
                          {conv.customer?.name || 'Ziyaretçi'}
                        </span>
                        <span className="tp-conv-item__time">{dateTimeStr}</span>
                      </div>
                      <div className="tp-conv-item__bottom">
                        <p className="tp-conv-item__preview">
                          {conv.lastMessage || 'Yeni sohbet'}
                        </p>
                        {conv.unreadCountTenant > 0 && (
                          <span className="tp-conv-item__badge">{conv.unreadCountTenant}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )
          ) : (
            /* Platform Destek Sekmesi */
            <div
              className={`tp-conv-item ${activeTab === 'support' ? 'tp-conv-item--active' : ''}`}
              onClick={() => {
                setMobileView('chat');
              }}
            >
              <div className="tp-conv-item__avatar" style={{ color: '#10b981' }}>
                <Headphones size={20} />
              </div>
              <div className="tp-conv-item__content">
                <div className="tp-conv-item__top">
                  <span className="tp-conv-item__name" style={{ color: '#10b981' }}>
                    TeknikPro Yönetim Masası
                  </span>
                  {supportConv?.lastMessageAt && (
                    <span className="tp-conv-item__time">
                      {formatChatDateTime(supportConv.lastMessageAt)}
                    </span>
                  )}
                </div>
                <div className="tp-conv-item__bottom">
                  <p className="tp-conv-item__preview">
                    {supportConv?.lastMessage || 'SaaS platform ekibine doğrudan mesaj gönderin'}
                  </p>
                  {unreadSupportCount > 0 && (
                    <span className="tp-conv-item__badge">{unreadSupportCount}</span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Sağ Sütun: Aktif Mesaj Akışı */}
      <main className="tp-messages-main">
        {activeConversation ? (
          <>
            {/* Header Bar */}
            <div className="tp-chat-header-bar">
              <div className="tp-chat-header-bar__left">
                {/* Mobil & Tablette Geri Dön Butonu */}
                <button
                  type="button"
                  className="tp-chat-back-btn"
                  onClick={() => setMobileView('list')}
                  title="Konuşmalara Dön"
                  aria-label="Konuşmalara Dön"
                >
                  <ArrowLeft size={18} />
                  <span>Sohbetler</span>
                </button>

                <div className="tp-chat-header-bar__user">
                  <div className="tp-chat-header-bar__avatar">
                    {activeTab === 'support' ? (
                      <Headphones size={18} color="#10b981" />
                    ) : (
                      activeConversation.customer?.name?.charAt(0).toUpperCase() || 'M'
                    )}
                  </div>
                  <div className="tp-chat-header-bar__info">
                    <h3 className="tp-chat-header-bar__name">
                      {activeTab === 'support'
                        ? 'TeknikPro Süper Admin & Platform Desteği'
                        : activeConversation.customer?.name || 'Ziyaretçi'}
                    </h3>
                    <div className="tp-chat-header-bar__sub">
                      {activeTab === 'customers' ? (
                        <>
                          {activeConversation.customer?.phone && (
                            <span className="tp-chat-header-phone">
                              <Phone size={11} />
                              <a
                                href={`tel:${activeConversation.customer.phone}`}
                                style={{ color: 'inherit', textDecoration: 'none' }}
                              >
                                {activeConversation.customer.phone}
                              </a>
                            </span>
                          )}
                          {activeConversation.customer?.phone && <span className="tp-chat-header-sep">•</span>}
                          <span className="tp-chat-header-room">
                            Oda: <code>{activeConversation.customer?.sessionId?.substring(0, 8)}</code>
                          </span>
                        </>
                      ) : (
                        <span>Resmi platform destek kanalı</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="tp-chat-header-bar__actions">
                <button
                  type="button"
                  className="tp-chat-action-btn"
                  onClick={() => setPendingAction('clear')}
                  disabled={messages.length === 0}
                  title="Bu sohbetteki tüm mesajları temizle"
                >
                  <Eraser size={15} />
                  <span className="tp-chat-btn-text">Temizle</span>
                </button>

                {activeTab === 'customers' && (
                  <button
                    type="button"
                    className="tp-chat-action-btn tp-chat-action-btn--danger"
                    onClick={() => setPendingAction('delete')}
                    title="Bu sohbeti kalıcı olarak sil"
                  >
                    <Trash2 size={15} />
                    <span className="tp-chat-btn-text">Sohbeti Sil</span>
                  </button>
                )}

                {activeTab === 'customers' && (
                  <Link
                    to={`/panel/servisler/yeni?musteri=${encodeURIComponent(
                      activeConversation.customer?.name || ''
                    )}&telefon=${encodeURIComponent(activeConversation.customer?.phone || '')}`}
                    className="tp-chat-action-btn tp-chat-action-btn--primary"
                    title="Bu müşteriye hemen servis kaydı aç"
                  >
                    <PlusCircle size={15} />
                    <span className="tp-chat-btn-text">Servis Kaydı Aç</span>
                  </Link>
                )}

                <a
                  href={`/${currentTenant.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="tp-chat-action-btn"
                  title="Web sitenizdeki canlı widget'ı test edin"
                >
                  <ExternalLink size={15} />
                  <span className="tp-chat-btn-text">Sitede Test Et</span>
                </a>
              </div>
            </div>

            {/* Onay Çubuğu (Mesajları Temizle / Sohbeti Sil) */}
            {pendingAction && (
              <div className="tp-chat-confirm-banner">
                <div className="tp-chat-confirm-banner__text">
                  <AlertTriangle size={15} color="#f87171" />
                  <span>
                    {pendingAction === 'clear'
                      ? 'Bu sohbetteki tüm mesajlar kalıcı olarak temizlensin mi?'
                      : `"${activeConversation.customer?.name || 'Ziyaretçi'}" sohbeti ve tüm mesajları kalıcı olarak silinsin mi?`}
                  </span>
                </div>
                <div className="tp-chat-confirm-banner__actions">
                  <button
                    type="button"
                    className="tp-chat-confirm-banner__btn tp-chat-confirm-banner__btn--cancel"
                    onClick={() => setPendingAction(null)}
                    disabled={isActionLoading}
                  >
                    Vazgeç
                  </button>
                  <button
                    type="button"
                    className="tp-chat-confirm-banner__btn tp-chat-confirm-banner__btn--danger"
                    onClick={handleConfirmAction}
                    disabled={isActionLoading}
                  >
                    {isActionLoading
                      ? 'İşleniyor...'
                      : pendingAction === 'clear'
                      ? 'Mesajları Temizle'
                      : 'Sohbeti Sil'}
                  </button>
                </div>
              </div>
            )}

            {/* Mesaj Akışı */}
            <div className="tp-chat-stream">
              {messages.length === 0 ? (
                <div className="tp-chat-empty">
                  <Sparkles size={28} color="var(--accent-primary, #3b82f6)" />
                  <h3>Henüz bir mesaj gönderilmedi</h3>
                  <p>
                    {activeTab === 'support'
                      ? 'Platform ekibimizle görüşmek için aşağıdan ilk sorunuzu yazabilirsiniz.'
                      : 'Müşterinize ilk karşılama veya bilgi mesajını yazarak iletişimi başlatabilirsiniz.'}
                  </p>
                </div>
              ) : (
                messages.map((msg, index) => {
                  const isMe = msg.senderType === 'tenant';
                  const currentDateLabel = formatChatDate(msg.createdAt);
                  const prevDateLabel = index > 0 ? formatChatDate(messages[index - 1].createdAt) : '';
                  const showDateDivider = currentDateLabel && currentDateLabel !== prevDateLabel;
                  const dateTimeFormatted = formatChatDateTime(msg.createdAt);

                  return (
                    <React.Fragment key={msg.id}>
                      {showDateDivider && (
                        <div className="tp-chat-stream-date-divider">
                          <span>{currentDateLabel}</span>
                        </div>
                      )}
                      <div
                        className={`tp-chat-row ${isMe ? 'tp-chat-row--me' : 'tp-chat-row--other'}`}
                      >
                        <div className="tp-chat-bubble-wrap">
                          {isMe && (
                            <button
                              type="button"
                              className="tp-chat-msg-del-btn"
                              onClick={() => handleDeleteSingleMessage(msg.id)}
                              title="Mesajı Sil"
                              aria-label="Mesajı Sil"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                          <div className="tp-chat-bubble">{msg.text}</div>
                          {!isMe && (
                            <button
                              type="button"
                              className="tp-chat-msg-del-btn"
                              onClick={() => handleDeleteSingleMessage(msg.id)}
                              title="Mesajı Sil"
                              aria-label="Mesajı Sil"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                        <div className="tp-chat-meta">
                          <span>{msg.senderName}</span>
                          <span>•</span>
                          <span>{dateTimeFormatted}</span>
                          {isMe && <CheckCheck size={12} color="rgba(255,255,255,0.7)" />}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Hızlı Cevap Şablonları (Müşteri sekmesinde) */}
            {activeTab === 'customers' && (
              <div className="tp-chat-quick-replies">
                <span className="tp-quick-reply-label">
                  Hızlı:
                </span>
                {quickReplies.map((r, i) => (
                  <button
                    key={i}
                    type="button"
                    className="tp-quick-reply-btn"
                    onClick={() => handleSendMessage(r)}
                    title={r}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}

            {/* Mesaj Giriş Çubuğu */}
            <div className="tp-chat-input-bar">
              <input
                type="text"
                placeholder={
                  activeTab === 'support'
                    ? 'TeknikPro Süper Admin ekibine mesaj yazın... (Enter)'
                    : 'Müşteriye yanıt yazın... (Enter)'
                }
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isSending}
              />
              <button
                type="button"
                onClick={() => handleSendMessage()}
                disabled={!inputText.trim() || isSending}
                title="Gönder"
              >
                <Send size={18} />
              </button>
            </div>
          </>
        ) : (
          <div className="tp-chat-empty">
            <MessageSquare size={40} color="var(--accent-primary, #3b82f6)" />
            <h3>Bir Konuşma Seçin</h3>
            <p>
              Müşterileriniz web sayfanızdan yazdıkça sol listede belirecektir. Ya da TeknikPro Destek sekmesinden platform yöneticileriyle iletişime geçebilirsiniz.
            </p>
            <button
              type="button"
              className="tp-chat-back-btn"
              style={{ display: 'inline-flex', marginTop: 12 }}
              onClick={() => setMobileView('list')}
            >
              <ArrowLeft size={16} />
              <span>Konuşma Listesini Göster</span>
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
