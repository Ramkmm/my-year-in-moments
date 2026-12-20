import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  Camera,
  Check,
  Copy,
  Lock,
  Mail,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import {
  acceptGroupInvite,
  createGroupInvite,
  createGroupMoment,
  createPrivateGroup,
  deleteGroupMoment,
  fetchGroupDetails,
  fetchGroupMembers,
  fetchUserGroups,
  formatCloudError,
  removeGroupAvatar,
  signStoragePaths,
  uploadGroupAvatar,
} from '../lib/cloudStore';
import {
  GROUP_CATEGORIES,
  categoryLabel,
  type EventCategory,
  type GroupInviteRow,
  type GroupMemberProfile,
  type GroupMomentWithPhotos,
  type GroupWithRole,
  type PlanLimitRow,
  type ProfileRow,
} from '../types/journal';
import { PhotoSurface } from './PhotoSurface';

export function GroupsModal({
  userId,
  profile,
  planLimit,
  initialInviteToken,
  onClose,
  onConsumeInviteToken,
  onStorageChanged,
}: {
  userId: string;
  profile: ProfileRow;
  planLimit: PlanLimitRow;
  initialInviteToken: string;
  onClose: () => void;
  onConsumeInviteToken: () => void;
  onStorageChanged?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<'my_groups' | 'create_join'>(
    initialInviteToken ? 'create_join' : 'my_groups'
  );
  const [groups, setGroups] = useState<GroupWithRole[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [avatarSignedUrls, setAvatarSignedUrls] = useState<Record<string, string>>({});
  const [groupMoments, setGroupMoments] = useState<GroupMomentWithPhotos[]>([]);
  const [invites, setInvites] = useState<GroupInviteRow[]>([]);
  const [momentPhotoUrls, setMomentPhotoUrls] = useState<Record<string, string>>({});
  const [members, setMembers] = useState<GroupMemberProfile[]>([]);
  const [memberAvatarUrls, setMemberAvatarUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create group state
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupCategory, setGroupCategory] = useState<EventCategory>('personal');
  const [creating, setCreating] = useState(false);

  // Group profile photo upload state
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Group Moment composer state
  const [momentTitle, setMomentTitle] = useState('');
  const [momentStory, setMomentStory] = useState('');
  const [momentCategory, setMomentCategory] = useState<EventCategory>('personal');
  const [momentDate, setMomentDate] = useState('');
  const [momentLocation, setMomentLocation] = useState('');
  const [momentPhotoFile, setMomentPhotoFile] = useState<File | null>(null);
  const [momentPhotoPreview, setMomentPhotoPreview] = useState('');
  const [postingMoment, setPostingMoment] = useState(false);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  const [copiedId, setCopiedId] = useState('');

  // Accept invite state
  const [joinToken, setJoinToken] = useState(initialInviteToken);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (initialInviteToken) {
      setJoinToken(initialInviteToken);
      setActiveTab('create_join');
    }
  }, [initialInviteToken]);

  const ownedGroups = useMemo(
    () => groups.filter((g) => g.role === 'owner' || g.owner_id === userId),
    [groups, userId]
  );
  const joinedGroups = useMemo(
    () => groups.filter((g) => g.role !== 'owner' && g.owner_id !== userId),
    [groups, userId]
  );

  const memberById = useMemo(
    () => new Map(members.map((m) => [m.user_id, m])),
    [members]
  );

  useEffect(() => {
    return () => {
      if (momentPhotoPreview) URL.revokeObjectURL(momentPhotoPreview);
    };
  }, [momentPhotoPreview]);

  const loadGroups = async (preferId?: string) => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchUserGroups(userId);
      setGroups(list);
      const avatarPaths = list.map((g) => g.avatar_path ?? '').filter(Boolean);
      const signedAvatars = await signStoragePaths(avatarPaths).catch(() => ({}));
      setAvatarSignedUrls(signedAvatars);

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
      setGroupMoments([]);
      setInvites([]);
      setMomentPhotoUrls({});
      setMembers([]);
      setMemberAvatarUrls({});
      return;
    }
    setDetailsLoading(true);
    try {
      const [detailsRes, membersRes] = await Promise.allSettled([
        fetchGroupDetails(groupId),
        fetchGroupMembers(groupId),
      ]);

      if (detailsRes.status === 'fulfilled') {
        setGroupMoments(detailsRes.value.moments);
        setInvites(detailsRes.value.invites);
        setMomentPhotoUrls(detailsRes.value.signedUrls);
      } else {
        setError(formatCloudError(detailsRes.reason, 'group'));
      }

      if (membersRes.status === 'fulfilled') {
        setMembers(membersRes.value.members);
        setMemberAvatarUrls(membersRes.value.avatarUrls);
      } else {
        setMembers([]);
        setMemberAvatarUrls({});
      }
    } finally {
      setDetailsLoading(false);
    }
  };

  const selectedGroup = groups.find((g) => g.id === selectedGroupId) ?? null;

  useEffect(() => {
    if (selectedGroupId) {
      void loadDetails(selectedGroupId);
      const grp = groups.find((g) => g.id === selectedGroupId);
      if (grp) {
        const allowed = GROUP_CATEGORIES.some((c) => c.value === grp.category);
        setMomentCategory(allowed ? grp.category : 'personal');
      }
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
      setActiveTab('my_groups');
      await loadGroups(created.id);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setCreating(false);
    }
  };

  const handleGroupAvatarUpload = async (file: File) => {
    if (!selectedGroup) return;
    const validType =
      ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!validType) {
      setError('Please choose a JPG, PNG, or WebP photograph for the group photo.');
      return;
    }

    setError('');
    setNotice('');
    setUploadingAvatar(true);
    try {
      const { storagePath, signedUrl } = await uploadGroupAvatar(
        selectedGroup.id,
        file,
        file.name,
        selectedGroup.avatar_path
      );
      setGroups((prev) =>
        prev.map((g) => (g.id === selectedGroup.id ? { ...g, avatar_path: storagePath } : g))
      );
      setAvatarSignedUrls((prev) => ({ ...prev, [storagePath]: signedUrl }));
      setNotice('Updated group profile photograph.');
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'upload'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveGroupAvatar = async () => {
    if (!selectedGroup || !selectedGroup.avatar_path) return;
    setError('');
    setNotice('');
    try {
      const oldPath = selectedGroup.avatar_path;
      await removeGroupAvatar(selectedGroup.id, oldPath);
      setGroups((prev) => prev.map((g) => (g.id === selectedGroup.id ? { ...g, avatar_path: null } : g)));
      setAvatarSignedUrls((prev) => {
        const copy = { ...prev };
        delete copy[oldPath];
        return copy;
      });
      setNotice('Removed group profile photograph.');
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    }
  };

  const handlePickMomentPhoto = (file: File) => {
    const validType =
      ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!validType) {
      setError('Please choose a JPG, PNG, or WebP photograph.');
      return;
    }
    setError('');
    if (momentPhotoPreview) URL.revokeObjectURL(momentPhotoPreview);
    setMomentPhotoFile(file);
    setMomentPhotoPreview(URL.createObjectURL(file));
  };

  const clearMomentPhotoDraft = () => {
    if (momentPhotoPreview) URL.revokeObjectURL(momentPhotoPreview);
    setMomentPhotoFile(null);
    setMomentPhotoPreview('');
  };

  const handlePostGroupMoment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedGroup) return;
    if (!momentTitle.trim() && !momentStory.trim() && !momentPhotoFile) {
      setError('Add a title, memory, or photograph before posting.');
      return;
    }

    setError('');
    setNotice('');
    setPostingMoment(true);
    try {
      await createGroupMoment(
        userId,
        selectedGroup.id,
        {
          title: momentTitle,
          story: momentStory,
          category: momentCategory,
          locationName: momentLocation,
          happenedOn: momentDate,
        },
        momentPhotoFile,
        momentPhotoFile?.name
      );
      setMomentTitle('');
      setMomentStory('');
      setMomentDate('');
      setMomentLocation('');
      clearMomentPhotoDraft();
      setNotice(`Posted moment to ${selectedGroup.name}.`);
      await loadDetails(selectedGroup.id);
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'upload'));
    } finally {
      setPostingMoment(false);
    }
  };

  const handleDeleteGroupMoment = async (item: GroupMomentWithPhotos) => {
    if (!selectedGroup) return;
    setError('');
    setNotice('');
    try {
      await deleteGroupMoment(item.moment.id, item.photos);
      setNotice('Deleted group moment.');
      await loadDetails(selectedGroup.id);
      onStorageChanged?.();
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
      const groupId = await acceptGroupInvite(joinToken);
      setJoinToken('');
      onConsumeInviteToken();
      setNotice('Joined private group!');
      setActiveTab('my_groups');
      await loadGroups(groupId ?? undefined);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setJoining(false);
    }
  };

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(''), 1800);
    } catch {
      /* ignore */
    }
  };

  const canCreate = planLimit.can_create_groups && profile.plan !== 'free';
  const isSelectedOwner = Boolean(
    selectedGroup && (selectedGroup.role === 'owner' || selectedGroup.owner_id === userId)
  );
  const selectedGroupAvatarUrl =
    selectedGroup?.avatar_path ? avatarSignedUrls[selectedGroup.avatar_path] ?? '' : '';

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

        <div className="auth-tabs groups-top-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'my_groups'}
            className={activeTab === 'my_groups' ? 'active' : ''}
            onClick={() => setActiveTab('my_groups')}
          >
            My Groups ({groups.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'create_join'}
            className={activeTab === 'create_join' ? 'active' : ''}
            onClick={() => setActiveTab('create_join')}
          >
            Create &amp; Join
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

        {activeTab === 'create_join' ? (
          <div className="groups-create-join-grid">
            <div>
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
                  placeholder="Group name (e.g. Family Reunion or Class of 2018)"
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
                  {GROUP_CATEGORIES.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </select>
                <button type="submit" className="button button-dark" disabled={creating}>
                  <Plus size={14} /> {creating ? 'Creating...' : 'Create group'}
                </button>
              </form>
            </div>

            <div>
              <div className="groups-section-title">Join via invite link or token</div>
              <p className="groups-muted" style={{ marginBottom: 10 }}>
                Paste the invite link or token shared by a group owner to join their private circle. Invited members
                only see moments posted inside that group—never personal yearbooks.
              </p>
              <form className="group-invite-join" onSubmit={(e) => void handleAcceptInvite(e)}>
                <input
                  type="text"
                  placeholder="Paste invite link or token"
                  value={joinToken}
                  onChange={(e) => setJoinToken(e.target.value)}
                />
                <button type="submit" className="button button-dark" disabled={joining}>
                  {joining ? 'Joining...' : 'Join group'}
                </button>
              </form>
            </div>
          </div>
        ) : (
          <div className="groups-grid">
            <div className="groups-sidebar">
              {loading ? (
                <p className="groups-muted">Loading groups...</p>
              ) : groups.length === 0 ? (
                <div className="groups-empty" style={{ padding: 20 }}>
                  <p>You have no groups yet.</p>
                  <button
                    type="button"
                    className="button button-dark"
                    onClick={() => setActiveTab('create_join')}
                  >
                    Create or join a group
                  </button>
                </div>
              ) : (
                <>
                  <div className="groups-section-title">Owned Groups ({ownedGroups.length})</div>
                  {ownedGroups.length === 0 ? (
                    <p className="groups-muted">No owned groups.</p>
                  ) : (
                    <div className="groups-list">
                      {ownedGroups.map((g) => (
                        <button
                          type="button"
                          key={g.id}
                          className={`group-list-item ${g.id === selectedGroupId ? 'active' : ''}`}
                          onClick={() => setSelectedGroupId(g.id)}
                        >
                          <div className="group-list-row">
                            <div className="group-list-avatar">
                              {g.avatar_path && avatarSignedUrls[g.avatar_path] ? (
                                <img src={avatarSignedUrls[g.avatar_path]} alt="" />
                              ) : (
                                <Users size={14} />
                              )}
                            </div>
                            <div>
                              <strong>{g.name}</strong>
                              <span>
                                {categoryLabel(g.category)} · {g.role}
                              </span>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="groups-section-title" style={{ marginTop: 18 }}>
                    Joined Groups ({joinedGroups.length})
                  </div>
                  {joinedGroups.length === 0 ? (
                    <p className="groups-muted">No joined groups yet.</p>
                  ) : (
                    <div className="groups-list">
                      {joinedGroups.map((g) => (
                        <button
                          type="button"
                          key={g.id}
                          className={`group-list-item ${g.id === selectedGroupId ? 'active' : ''}`}
                          onClick={() => setSelectedGroupId(g.id)}
                        >
                          <div className="group-list-row">
                            <div className="group-list-avatar">
                              {g.avatar_path && avatarSignedUrls[g.avatar_path] ? (
                                <img src={avatarSignedUrls[g.avatar_path]} alt="" />
                              ) : (
                                <Users size={14} />
                              )}
                            </div>
                            <div>
                              <strong>{g.name}</strong>
                              <span>
                                {categoryLabel(g.category)} · {g.role}
                              </span>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="groups-main">
              {!selectedGroup ? (
                <div className="groups-empty">
                  <Sparkles size={18} />
                  <p>
                    Select a group to view its dedicated profile, post group moments, or invite members. Personal
                    yearbook photos are never shared here.
                  </p>
                </div>
              ) : (
                <>
                  <div className="group-detail-head">
                    <div className="group-profile-header">
                      <div className="group-avatar-circle">
                        {selectedGroupAvatarUrl ? (
                          <img src={selectedGroupAvatarUrl} alt={selectedGroup.name} />
                        ) : (
                          <Users size={22} strokeWidth={1.6} />
                        )}
                      </div>
                      <div>
                        <h3>{selectedGroup.name}</h3>
                        {selectedGroup.description && <p>{selectedGroup.description}</p>}
                        {isSelectedOwner && (
                          <div className="group-avatar-actions">
                            <label className="upload-button">
                              <Camera size={12} />{' '}
                              {uploadingAvatar
                                ? 'Uploading...'
                                : selectedGroup.avatar_path
                                  ? 'Change group photo'
                                  : 'Add group photo'}
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                                disabled={uploadingAvatar}
                                onChange={(e) => {
                                  const input = e.currentTarget;
                                  const file = input.files?.[0];
                                  input.value = '';
                                  if (file) void handleGroupAvatarUpload(file);
                                }}
                              />
                            </label>
                            {selectedGroup.avatar_path && (
                              <button
                                type="button"
                                className="remove-photo"
                                onClick={() => void handleRemoveGroupAvatar()}
                              >
                                <Trash2 size={12} /> Remove
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="group-role-badge">
                      {categoryLabel(selectedGroup.category)} · {selectedGroup.role.toUpperCase()}
                    </span>
                  </div>

                  <div className="groups-section-title">Post a moment to {selectedGroup.name}</div>
                  <form className="group-moment-composer" onSubmit={(e) => void handlePostGroupMoment(e)}>
                    <div className="group-moment-row">
                      <input
                        type="text"
                        placeholder="Moment title (e.g. Sunday dinner)"
                        value={momentTitle}
                        onChange={(e) => setMomentTitle(e.target.value)}
                      />
                      <select
                        aria-label="Moment category"
                        value={momentCategory}
                        onChange={(e) => setMomentCategory(e.target.value as EventCategory)}
                      >
                        {GROUP_CATEGORIES.map((cat) => (
                          <option key={cat.value} value={cat.value}>
                            {cat.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="group-moment-row">
                      <input
                        type="date"
                        aria-label="Moment date"
                        value={momentDate}
                        onChange={(e) => setMomentDate(e.target.value)}
                      />
                      <input
                        type="text"
                        placeholder="Location (optional)"
                        value={momentLocation}
                        onChange={(e) => setMomentLocation(e.target.value)}
                      />
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Write a shared memory for this group..."
                      value={momentStory}
                      onChange={(e) => setMomentStory(e.target.value)}
                    />
                    {momentPhotoPreview && (
                      <div className="group-moment-preview">
                        <img src={momentPhotoPreview} alt="Moment preview" />
                        <button type="button" className="remove-photo" onClick={clearMomentPhotoDraft}>
                          <Trash2 size={12} /> Remove photo
                        </button>
                      </div>
                    )}
                    <div className="group-moment-actions">
                      <label className="upload-button">
                        <Upload size={13} /> {momentPhotoFile ? 'Change photograph' : 'Attach photograph'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                          onChange={(e) => {
                            const input = e.currentTarget;
                            const file = input.files?.[0];
                            input.value = '';
                            if (file) handlePickMomentPhoto(file);
                          }}
                        />
                      </label>
                      <button type="submit" className="button button-dark" disabled={postingMoment}>
                        <Plus size={14} /> {postingMoment ? 'Posting...' : 'Post group moment'}
                      </button>
                    </div>
                  </form>

                  <div className="groups-section-title" style={{ marginTop: 18 }}>
                    Members ({members.length})
                  </div>
                  {detailsLoading && members.length === 0 ? (
                    <p className="groups-muted">Loading members...</p>
                  ) : members.length === 0 ? (
                    <p className="groups-muted">Member roster unavailable.</p>
                  ) : (
                    <div className="group-members-list">
                      {members.map((m) => {
                        const avatarSrc = m.avatar_url ? memberAvatarUrls[m.avatar_url] ?? '' : '';
                        const nameLabel = m.display_name || m.email || 'Member';
                        return (
                          <div className="group-member-chip" key={m.user_id}>
                            <div className="group-member-avatar">
                              {avatarSrc ? <img src={avatarSrc} alt="" /> : <UserIcon size={13} />}
                            </div>
                            <div className="group-member-info">
                              <strong>{nameLabel}</strong>
                              {m.display_name && m.email && <span>{m.email}</span>}
                            </div>
                            <em className={`group-member-role role-${m.role}`}>{m.role.toUpperCase()}</em>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="groups-section-title" style={{ marginTop: 18 }}>
                    Group moments ({groupMoments.length})
                  </div>
                  {detailsLoading ? (
                    <p className="groups-muted">Loading group moments...</p>
                  ) : groupMoments.length === 0 ? (
                    <p className="groups-muted">No moments posted in this group yet.</p>
                  ) : (
                    <div className="group-shared-feed">
                      {groupMoments.map((item) => {
                        const { moment, photos } = item;
                        const url = photos[0]?.storage_path ? momentPhotoUrls[photos[0].storage_path] ?? '' : '';
                        const canDelete = isSelectedOwner || moment.author_id === userId;
                        const author = memberById.get(moment.author_id);
                        const authorLabel =
                          author?.display_name ||
                          author?.email ||
                          (moment.author_id === userId ? profile.display_name || profile.email : 'Group member');
                        const authorAvatarSrc =
                          author?.avatar_url ? memberAvatarUrls[author.avatar_url] ?? '' : '';
                        return (
                          <article className="group-shared-card" key={moment.id}>
                            <PhotoSurface
                              key={url || moment.id}
                              src={url}
                              alt={moment.title}
                              className="group-shared-thumb"
                            />
                            <div className="group-shared-body">
                              <div className="group-shared-top">
                                <div className="group-shared-meta">
                                  {categoryLabel(moment.category)}
                                  {moment.happened_on ? ` · ${moment.happened_on}` : ''}
                                  {moment.location_name ? (
                                    <>
                                      {' · '}
                                      <MapPin size={10} style={{ display: 'inline', verticalAlign: 'middle' }} />{' '}
                                      {moment.location_name}
                                    </>
                                  ) : null}
                                </div>
                                {canDelete && (
                                  <button
                                    type="button"
                                    className="remove-photo"
                                    aria-label={`Delete ${moment.title}`}
                                    onClick={() => void handleDeleteGroupMoment(item)}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>
                              <h4>{moment.title}</h4>
                              <div className="group-moment-author">
                                <span className="group-author-avatar">
                                  {authorAvatarSrc ? <img src={authorAvatarSrc} alt="" /> : <UserIcon size={10} />}
                                </span>
                                <span>Shared by {authorLabel}</span>
                              </div>
                              {moment.story && <p>{moment.story}</p>}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}

                  {(selectedGroup.role === 'owner' || selectedGroup.role === 'admin') && (
                    <>
                      <div className="groups-section-title" style={{ marginTop: 18 }}>
                        Invite members
                      </div>
                      <p className="groups-muted" style={{ marginBottom: 8 }}>
                        Creating an invite generates a shareable link and token below. Automatic server email is not
                        enabled yet—send the invite directly using Copy, WhatsApp, or Email.
                      </p>
                      <form className="group-invite-join" onSubmit={(e) => void handleSendInvite(e)}>
                        <input
                          type="email"
                          placeholder="friend@example.com"
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          required
                        />
                        <button type="submit" className="button button-dark" disabled={inviting}>
                          <Mail size={13} /> {inviting ? 'Creating...' : 'Create invite'}
                        </button>
                      </form>
                      {invites.length > 0 && (
                        <div className="invites-list">
                          {invites.map((inv) => {
                            const inviteLink = `${window.location.origin}/invite/${inv.invite_token}`;
                            const shareBody = `You're invited to join "${selectedGroup.name}" on My Year in Moments!\n\nOpen this invite link: ${inviteLink}\nOr paste invite token: ${inv.invite_token}`;
                            const waHref = `https://wa.me/?text=${encodeURIComponent(shareBody)}`;
                            const mailHref = `mailto:${encodeURIComponent(inv.invited_email)}?subject=${encodeURIComponent(
                              `Join "${selectedGroup.name}" on My Year in Moments`
                            )}&body=${encodeURIComponent(shareBody)}`;
                            return (
                              <div className="invite-row invite-row-rich" key={inv.id}>
                                <div className="invite-row-meta">
                                  <div>
                                    <strong>{inv.invited_email}</strong>
                                    <span className="invite-status-pill">{inv.status}</span>
                                  </div>
                                  <div className="invite-code-line">
                                    <span>Link:</span> <code>{inviteLink}</code>
                                  </div>
                                  <div className="invite-code-line">
                                    <span>Token:</span> <code>{inv.invite_token}</code>
                                  </div>
                                </div>
                                <div className="invite-row-actions">
                                  <button
                                    type="button"
                                    className="share-chip"
                                    onClick={() => void copyText(inviteLink, `link-${inv.id}`)}
                                  >
                                    {copiedId === `link-${inv.id}` ? <Check size={12} /> : <Copy size={12} />}
                                    {copiedId === `link-${inv.id}` ? 'Copied link' : 'Copy link'}
                                  </button>
                                  <button
                                    type="button"
                                    className="share-chip"
                                    onClick={() => void copyText(inv.invite_token, `token-${inv.id}`)}
                                  >
                                    {copiedId === `token-${inv.id}` ? <Check size={12} /> : <Copy size={12} />}
                                    {copiedId === `token-${inv.id}` ? 'Copied token' : 'Copy token'}
                                  </button>
                                  <a
                                    className="share-chip"
                                    href={waHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    Send via WhatsApp
                                  </a>
                                  <a className="share-chip" href={mailHref}>
                                    Send via Email
                                  </a>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
