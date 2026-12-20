import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Check, Copy, Lock, Mail, Plus, Share2, Sparkles, Users, X } from 'lucide-react';
import {
  acceptGroupInvite,
  createGroupInvite,
  createPrivateGroup,
  fetchGroupDetails,
  fetchUserGroups,
  formatCloudError,
  shareChapterWithGroup,
  unshareChapterFromGroup,
} from '../lib/cloudStore';
import {
  EVENT_CATEGORIES,
  categoryLabel,
  pad2,
  type ChapterRow,
  type EventCategory,
  type GroupInviteRow,
  type GroupWithRole,
  type PlanLimitRow,
  type ProfileRow,
  type SharedGroupChapter,
} from '../types/journal';
import { PhotoSurface } from './PhotoSurface';

export function GroupsModal({
  userId,
  profile,
  planLimit,
  userChapters,
  initialInviteToken,
  onClose,
  onConsumeInviteToken,
}: {
  userId: string;
  profile: ProfileRow;
  planLimit: PlanLimitRow;
  userChapters: ChapterRow[];
  initialInviteToken: string;
  onClose: () => void;
  onConsumeInviteToken: () => void;
}) {
  const [groups, setGroups] = useState<GroupWithRole[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [shares, setShares] = useState<SharedGroupChapter[]>([]);
  const [invites, setInvites] = useState<GroupInviteRow[]>([]);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create group state
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupCategory, setGroupCategory] = useState<EventCategory>('personal');
  const [creating, setCreating] = useState(false);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  const [copiedToken, setCopiedToken] = useState('');

  // Accept invite state
  const [joinToken, setJoinToken] = useState(initialInviteToken);
  const [joining, setJoining] = useState(false);

  const loadGroups = async (preferId?: string) => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchUserGroups(userId);
      setGroups(list);
      if (preferId && list.some((g) => g.id === preferId)) {
        setSelectedGroupId(preferId);
      } else if (list.length > 0 && !list.some((g) => g.id === selectedGroupId)) {
        setSelectedGroupId(list[0].id);
      }
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadGroups();
  }, [userId]);

  const loadDetails = async (groupId: string) => {
    if (!groupId) {
      setShares([]);
      setInvites([]);
      return;
    }
    setDetailsLoading(true);
    try {
      const details = await fetchGroupDetails(groupId);
      setShares(details.shares);
      setInvites(details.invites);
      setSignedUrls(details.signedUrls);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setDetailsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedGroupId) {
      void loadDetails(selectedGroupId);
    }
  }, [selectedGroupId]);

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!planLimit.can_create_groups || profile.plan === 'free') {
      setError(
        `Your ${profile.plan.toUpperCase()} plan cannot create private groups (limit: ${planLimit.max_private_groups}). Upgrade to Pro or Prime to create private groups.`
      );
      return;
    }

    if (!groupName.trim()) {
      setError('Enter a name for your private group.');
      return;
    }

    setCreating(true);
    try {
      const created = await createPrivateGroup(userId, {
        name: groupName,
        description: groupDesc,
        category: groupCategory,
      });
      setGroupName('');
      setGroupDesc('');
      setNotice(`Created private group "${created.name}".`);
      await loadGroups(created.id);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setCreating(false);
    }
  };

  const handleToggleShare = async (chapterId: string, currentlyShared: boolean) => {
    if (!selectedGroupId) return;
    setError('');
    setNotice('');
    try {
      if (currentlyShared) {
        await unshareChapterFromGroup(chapterId, selectedGroupId);
        setNotice('Removed chapter from group.');
      } else {
        await shareChapterWithGroup(chapterId, selectedGroupId, userId);
        setNotice('Shared chapter with group.');
      }
      await loadDetails(selectedGroupId);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    }
  };

  const handleSendInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedGroupId || !inviteEmail.trim()) return;
    setError('');
    setNotice('');
    setInviting(true);
    try {
      const inv = await createGroupInvite(selectedGroupId, userId, inviteEmail);
      setInviteEmail('');
      setNotice(`Invite created for ${inv.invited_email}. Copy and share the invite link below.`);
      await loadDetails(selectedGroupId);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setInviting(false);
    }
  };

  const handleAcceptInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!joinToken.trim()) return;
    setError('');
    setNotice('');
    setJoining(true);
    try {
      const cleanToken = joinToken.includes('/invite/') ? joinToken.split('/invite/').pop() ?? '' : joinToken;
      const groupId = await acceptGroupInvite(cleanToken, userId);
      setJoinToken('');
      onConsumeInviteToken();
      setNotice('Joined private group!');
      await loadGroups(groupId);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setJoining(false);
    }
  };

  const copyInviteLink = async (token: string) => {
    const url = `${window.location.origin}/invite/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      window.setTimeout(() => setCopiedToken(''), 1800);
    } catch {
      /* ignore */
    }
  };

  const selectedGroup = groups.find((g) => g.id === selectedGroupId) ?? null;
  const sharedChapterIds = new Set(shares.map((s) => s.chapter.id));
  const canCreate = planLimit.can_create_groups && profile.plan !== 'free';

  return (
    <motion.div
      className="modal-backdrop"
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        className="modal-card groups-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Private groups"
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
      >
        <div className="modal-head">
          <div>
            <div className="eyebrow">
              <Users size={12} /> PRIVATE CIRCLES · {profile.plan.toUpperCase()} PLAN
            </div>
            <h2>Private Groups</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close private groups">
            <X size={17} />
          </button>
        </div>

        {error && (
          <p className="editor-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="editor-info" role="status">
            {notice}
          </p>
        )}

        <div className="groups-grid">
          <div className="groups-sidebar">
            <div className="groups-section-title">Create a private group</div>
            {!canCreate && (
              <div className="upgrade-callout">
                <Lock size={14} />
                <span>
                  Free plan accounts cannot create private groups. Upgrade to <strong>Pro</strong> or{' '}
                  <strong>Prime</strong> to create up to {planLimit.max_private_groups || 5}+ circles.
                </span>
              </div>
            )}
            <form className="group-form" onSubmit={(e) => void handleCreateGroup(e)}>
              <input
                type="text"
                placeholder="Group name (e.g. Goa 2026 Crew)"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
              />
              <input
                type="text"
                placeholder="Short description"
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
              />
              <select
                aria-label="Group category"
                value={groupCategory}
                onChange={(e) => setGroupCategory(e.target.value as EventCategory)}
              >
                {EVENT_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
              <button type="submit" className="button button-dark" disabled={creating}>
                <Plus size={14} /> {creating ? 'Creating...' : 'Create group'}
              </button>
            </form>

            <div className="groups-section-title" style={{ marginTop: 18 }}>
              Join via invite token
            </div>
            <form className="group-invite-join" onSubmit={(e) => void handleAcceptInvite(e)}>
              <input
                type="text"
                placeholder="Paste invite link or token"
                value={joinToken}
                onChange={(e) => setJoinToken(e.target.value)}
              />
              <button type="submit" className="share-chip" disabled={joining}>
                {joining ? 'Joining...' : 'Join'}
              </button>
            </form>

            <div className="groups-section-title" style={{ marginTop: 18 }}>
              Your groups ({groups.length})
            </div>
            {loading ? (
              <p className="groups-muted">Loading groups...</p>
            ) : groups.length === 0 ? (
              <p className="groups-muted">No groups yet.</p>
            ) : (
              <div className="groups-list">
                {groups.map((g) => (
                  <button
                    type="button"
                    key={g.id}
                    className={`group-list-item ${g.id === selectedGroupId ? 'active' : ''}`}
                    onClick={() => setSelectedGroupId(g.id)}
                  >
                    <strong>{g.name}</strong>
                    <span>
                      {categoryLabel(g.category)} · {g.role}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="groups-main">
            {!selectedGroup ? (
              <div className="groups-empty">
                <Sparkles size={18} />
                <p>Select or create a group to share chapters, view group memories, and send invite links.</p>
              </div>
            ) : (
              <>
                <div className="group-detail-head">
                  <div>
                    <h3>{selectedGroup.name}</h3>
                    {selectedGroup.description && <p>{selectedGroup.description}</p>}
                  </div>
                  <span className="group-role-badge">{selectedGroup.role.toUpperCase()}</span>
                </div>

                <div className="groups-section-title">Share your chapters into {selectedGroup.name}</div>
                {userChapters.length === 0 ? (
                  <p className="groups-muted">Create chapters in your yearbook first to share them here.</p>
                ) : (
                  <div className="group-share-picker">
                    {userChapters.map((ch) => {
                      const isShared = sharedChapterIds.has(ch.id);
                      return (
                        <button
                          type="button"
                          key={ch.id}
                          className={`group-chapter-chip ${isShared ? 'shared' : ''}`}
                          onClick={() => void handleToggleShare(ch.id, isShared)}
                        >
                          <Share2 size={12} />
                          <span>
                            {pad2(ch.chapter_number)} · {ch.title}
                          </span>
                          <em>{isShared ? 'Shared ✓' : 'Share'}</em>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="groups-section-title" style={{ marginTop: 18 }}>
                  Chapters shared in this group
                </div>
                {detailsLoading ? (
                  <p className="groups-muted">Loading shared chapters...</p>
                ) : shares.length === 0 ? (
                  <p className="groups-muted">No chapters shared into this group yet.</p>
                ) : (
                  <div className="group-shared-feed">
                    {shares.map(({ chapter, photos }) => {
                      const url = photos[0]?.storage_path ? signedUrls[photos[0].storage_path] ?? '' : '';
                      return (
                        <article className="group-shared-card" key={chapter.id}>
                          <PhotoSurface src={url} alt={chapter.title} className="group-shared-thumb" />
                          <div>
                            <div className="group-shared-meta">
                              {categoryLabel(chapter.category)}
                              {chapter.happened_on ? ` · ${chapter.happened_on}` : ''}
                            </div>
                            <h4>{chapter.title}</h4>
                            {chapter.story && <p>{chapter.story}</p>}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                <div className="groups-section-title" style={{ marginTop: 18 }}>
                  Invite members
                </div>
                <form className="group-invite-join" onSubmit={(e) => void handleSendInvite(e)}>
                  <input
                    type="email"
                    placeholder="friend@example.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    required
                  />
                  <button type="submit" className="button button-dark" disabled={inviting}>
                    <Mail size={13} /> {inviting ? 'Sending...' : 'Create invite'}
                  </button>
                </form>
                {invites.length > 0 && (
                  <div className="invites-list">
                    {invites.map((inv) => (
                      <div className="invite-row" key={inv.id}>
                        <div>
                          <strong>{inv.invited_email}</strong>
                          <span>{inv.status}</span>
                        </div>
                        <button
                          type="button"
                          className="share-chip"
                          onClick={() => void copyInviteLink(inv.invite_token)}
                        >
                          {copiedToken === inv.invite_token ? <Check size={12} /> : <Copy size={12} />}
                          {copiedToken === inv.invite_token ? 'Copied link' : 'Copy invite link'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
