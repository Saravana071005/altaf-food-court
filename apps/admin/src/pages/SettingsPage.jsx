import React, { useEffect, useState } from 'react';
import {
  Save,
  Upload,
  Server,
  QrCode,
  ChefHat,
  KeyRound,
  UserPlus,
  Trash2,
  ShieldCheck,
} from 'lucide-react';
import {
  API_BASE_URL,
  ENV_ORDERING_APP_URL,
  ORDERING_APP_URL,
  resolveOrderingBaseUrl,
} from '../api/client';
import QrCodeDisplay from '../components/QrCodeDisplay';
import { useAdmin } from '../context/AdminContext';

export default function SettingsPage() {
  const {
    user,
    settings,
    health,
    chefAccounts,
    saveSettings,
    fetchHealth,
    loadChefAccounts,
    createChefAccount,
    updateChefAccount,
    deleteChefAccount,
    changeOwnPassword,
    showToast,
  } = useAdmin();

  const [newChef, setNewChef] = useState({ chefId: '', name: '', password: '' });
  const [creatingChef, setCreatingChef] = useState(false);
  const [resetPassById, setResetPassById] = useState({});
  const [adminPassForm, setAdminPassForm] = useState({ currentPassword: '', newPassword: '' });
  const [updatingOwnPass, setUpdatingOwnPass] = useState(false);

  useEffect(() => {
    loadChefAccounts().catch(() => {});
  }, [loadChefAccounts]);

  const [form, setForm] = useState({
    restaurantName: 'ALTHAF FOOD COURT',
    tagline: '',
    address: '',
    phone: '',
    openingHours: '',
    serviceRadiusKm: 2,
    upiId: '',
    upiMerchantName: '',
    orderingAppUrl: ENV_ORDERING_APP_URL || ORDERING_APP_URL,
  });
  const [upiFile, setUpiFile] = useState(null);
  const [upiPreview, setUpiPreview] = useState('');
  const [clearUpiQr, setClearUpiQr] = useState(false);
  const [saving, setSaving] = useState(false);

  const orderingUrlResolution = resolveOrderingBaseUrl(settings);

  useEffect(() => {
    if (!settings) return;
    setForm({
      restaurantName: settings.restaurantName || 'ALTHAF FOOD COURT',
      tagline: settings.tagline || '',
      address: settings.address || '',
      phone: settings.phone || '',
      openingHours: settings.openingHours || '',
      serviceRadiusKm: settings.serviceRadiusKm ?? 2,
      upiId: settings.upiId || '',
      upiMerchantName: settings.upiMerchantName || '',
      orderingAppUrl: ENV_ORDERING_APP_URL || settings.orderingAppUrl || ORDERING_APP_URL,
    });
    setUpiPreview(settings.upiQrImageUrl || '');
    setUpiFile(null);
    setClearUpiQr(false);
  }, [settings]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUpiFile(file);
    setUpiPreview(URL.createObjectURL(file));
    setClearUpiQr(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, String(v)));
    if (clearUpiQr) fd.append('clearUpiQr', 'true');
    if (upiFile) fd.append('image', upiFile);

    setSaving(true);
    try {
      await saveSettings(fd);
    } catch (err) {
      showToast(err.message || 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const fallbackUpiUri = `upi://pay?pa=${encodeURIComponent(form.upiId || 'altaffoodcourt@upi')}&pn=${encodeURIComponent(form.upiMerchantName || 'Altaf Food Court')}&cu=INR`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem', maxWidth: 900 }}>
      <section className="card" style={{ padding: '1.15rem 1.25rem', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
        <div>
          <strong style={{ color: 'var(--color-burgundy-dark)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Server size={17} /> Shared Backend, MongoDB Atlas &amp; Cloudinary Health
          </strong>
          <div style={{ fontSize: '0.82rem', color: 'var(--color-muted)', marginTop: 3 }}>
            API Endpoint: <code>{API_BASE_URL}</code>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <span className={`badge ${health?.dbConnected ? 'badge-available' : 'badge-unavailable'}`}>
            MongoDB: {health?.dbConnected ? 'Connected' : health?.state || 'Disconnected'}
          </span>
          <span className={`badge ${health?.cloudinaryConfigured ? 'badge-available' : 'badge-limited'}`}>
            Cloudinary: {health?.cloudinaryConfigured ? 'Configured' : 'Pending Env'}
          </span>
          <button type="button" className="btn btn-outline btn-sm" onClick={fetchHealth}>Check Health</button>
        </div>
      </section>

      <form onSubmit={handleSubmit} className="card" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', color: 'var(--color-burgundy-dark)' }}>
          Restaurant, Ordering URL &amp; UPI QR Configuration
        </h2>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
          <div>
            <label htmlFor="s-name" className="form-label">Restaurant Name</label>
            <input id="s-name" className="input-field" value={form.restaurantName} onChange={(e) => setForm({ ...form, restaurantName: e.target.value })} />
          </div>
          <div>
            <label htmlFor="s-phone" className="form-label">Contact Phone</label>
            <input id="s-phone" className="input-field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
        </div>

        <div>
          <label htmlFor="s-tagline" className="form-label">Tagline</label>
          <input id="s-tagline" className="input-field" value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
          <div>
            <label htmlFor="s-addr" className="form-label">Address</label>
            <input id="s-addr" className="input-field" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div>
            <label htmlFor="s-hours" className="form-label">Opening Hours</label>
            <input id="s-hours" className="input-field" value={form.openingHours} onChange={(e) => setForm({ ...form, openingHours: e.target.value })} />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
          <div>
            <label htmlFor="s-order-url" className="form-label">Customer Ordering Website Base URL (for Table QRs)</label>
            <input
              id="s-order-url"
              className="input-field"
              placeholder="https://your-ordering-domain.vercel.app"
              value={form.orderingAppUrl}
              onChange={(e) => setForm({ ...form, orderingAppUrl: e.target.value })}
            />
            {ENV_ORDERING_APP_URL ? (
              <div style={{ fontSize: '0.78rem', color: 'var(--color-muted)', marginTop: 4 }}>
                Authoritative override active via <code>VITE_ORDERING_APP_URL</code>: <code>{ENV_ORDERING_APP_URL}</code>
              </div>
            ) : !orderingUrlResolution.isValid ? (
              <div style={{ fontSize: '0.78rem', color: 'var(--status-unavailable-text)', marginTop: 4 }}>
                {orderingUrlResolution.errorMessage}
              </div>
            ) : null}
          </div>
          <div>
            <label htmlFor="s-radius" className="form-label">Service Radius (KM)</label>
            <input id="s-radius" type="number" min="1" step="0.5" className="input-field" value={form.serviceRadiusKm} onChange={(e) => setForm({ ...form, serviceRadiusKm: e.target.value })} />
          </div>
        </div>

        <hr style={{ border: 'none', borderTop: '1px solid var(--color-border)' }} />

        <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', color: 'var(--color-burgundy-dark)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <QrCode size={18} /> Configurable UPI QR Settings
        </h3>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', alignItems: 'center' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div>
              <label htmlFor="s-upi" className="form-label">UPI ID</label>
              <input id="s-upi" className="input-field" value={form.upiId} onChange={(e) => setForm({ ...form, upiId: e.target.value })} />
            </div>
            <div>
              <label htmlFor="s-upin" className="form-label">Merchant Display Name</label>
              <input id="s-upin" className="input-field" value={form.upiMerchantName} onChange={(e) => setForm({ ...form, upiMerchantName: e.target.value })} />
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> Upload Custom UPI QR (Cloudinary)
                <input type="file" accept="image/*" onChange={handleFileChange} style={{ display: 'none' }} />
              </label>
              {upiPreview ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setUpiPreview(''); setUpiFile(null); setClearUpiQr(true); }}>
                  Revert to Dynamic UPI QR
                </button>
              ) : null}
            </div>
          </div>

          <div style={{ padding: '1rem', borderRadius: 'var(--radius-md)', background: 'var(--color-ivory)', border: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            {upiPreview ? (
              <img src={upiPreview} alt="UPI QR Preview" style={{ width: 150, height: 150, objectFit: 'contain', background: '#fff', padding: 6, borderRadius: 10 }} />
            ) : (
              <QrCodeDisplay value={fallbackUpiUri} size={150} alt="Dynamic UPI QR Preview" />
            )}
            <span style={{ fontSize: '0.78rem', color: 'var(--color-muted)' }}>Customer Checkout UPI QR</span>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={16} /> {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Owner Password & Chef Role Access Management (strictly ADMIN only) */}
      <section className="card" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', color: 'var(--color-burgundy-dark)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <ChefHat size={20} /> Staff &amp; Chef Access Management
            </h2>
            <div style={{ fontSize: '0.84rem', color: 'var(--color-muted)', marginTop: 2 }}>
              Only Admin ({user?.adminId}) can create, update, deactivate, or revoke Chef kitchen credentials. Chefs can log in separately at <code>/chef/login</code>.
            </div>
          </div>
          <span className="badge badge-silver">
            <ShieldCheck size={13} /> Role: {user?.role}
          </span>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newChef.chefId.trim() || newChef.password.length < 6) {
              showToast('Enter Chef ID (min 3 chars) and Password (min 6 chars).', 'error');
              return;
            }
            setCreatingChef(true);
            try {
              await createChefAccount(newChef);
              setNewChef({ chefId: '', name: '', password: '' });
            } catch (err) {
              showToast(err.message || 'Unable to create Chef login.', 'error');
            } finally {
              setCreatingChef(false);
            }
          }}
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', alignItems: 'end', padding: '1rem', borderRadius: 'var(--radius-md)', background: 'var(--color-ivory)', border: '1px solid var(--color-border)' }}
        >
          <div>
            <label htmlFor="new-chef-id" className="form-label">Chef ID / Username *</label>
            <input
              id="new-chef-id"
              className="input-field"
              placeholder="e.g. CHEF-01"
              value={newChef.chefId}
              onChange={(e) => setNewChef((p) => ({ ...p, chefId: e.target.value }))}
            />
          </div>
          <div>
            <label htmlFor="new-chef-name" className="form-label">Chef Display Name</label>
            <input
              id="new-chef-name"
              className="input-field"
              placeholder="Head Chef"
              value={newChef.name}
              onChange={(e) => setNewChef((p) => ({ ...p, name: e.target.value }))}
            />
          </div>
          <div>
            <label htmlFor="new-chef-pass" className="form-label">Password * (min 6 chars)</label>
            <input
              id="new-chef-pass"
              type="password"
              className="input-field"
              placeholder="Enter password"
              value={newChef.password}
              onChange={(e) => setNewChef((p) => ({ ...p, password: e.target.value }))}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={creatingChef}>
            <UserPlus size={16} /> {creatingChef ? 'Creating...' : 'Create Chef Login'}
          </button>
        </form>

        {chefAccounts.length === 0 ? (
          <div style={{ fontSize: '0.88rem', color: 'var(--color-muted)' }}>
            No Chef accounts configured in DB yet. Create a Chef login above or configure <code>CHEF_USERNAME</code> and <code>CHEF_PASSWORD</code> in backend environment variables.
          </div>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Chef ID</th>
                  <th>Name</th>
                  <th>Status</th>
                  <th>Reset Password</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {chefAccounts.map((chef) => (
                  <tr key={chef.id}>
                    <td><strong>{chef.adminId}</strong></td>
                    <td>{chef.name}</td>
                    <td>
                      <span className={`badge ${chef.isActive ? 'badge-available' : 'badge-unavailable'}`}>
                        {chef.isActive ? 'ACTIVE' : 'DISABLED'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                        <input
                          type="password"
                          className="input-field"
                          style={{ padding: '0.35rem 0.55rem', minWidth: 135, fontSize: '0.82rem' }}
                          placeholder="New password"
                          value={resetPassById[chef.id] || ''}
                          onChange={(e) =>
                            setResetPassById((p) => ({ ...p, [chef.id]: e.target.value }))
                          }
                        />
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={async () => {
                            const pwd = resetPassById[chef.id] || '';
                            if (pwd.length < 6) {
                              showToast('Password must be at least 6 characters.', 'error');
                              return;
                            }
                            try {
                              await updateChefAccount(chef.id, { password: pwd });
                              setResetPassById((p) => ({ ...p, [chef.id]: '' }));
                            } catch (err) {
                              showToast(err.message || 'Password update failed.', 'error');
                            }
                          }}
                        >
                          Save
                        </button>
                      </div>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() =>
                            updateChefAccount(chef.id, { isActive: !chef.isActive }).catch((err) =>
                              showToast(err.message || 'Status update failed.', 'error')
                            )
                          }
                        >
                          {chef.isActive ? 'Disable' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          title="Delete Chef Account"
                          onClick={() =>
                            deleteChefAccount(chef.id).catch((err) =>
                              showToast(err.message || 'Delete failed.', 'error')
                            )
                          }
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <hr style={{ border: 'none', borderTop: '1px solid var(--color-border)' }} />

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!adminPassForm.currentPassword || adminPassForm.newPassword.length < 6) {
              showToast('Enter current password and new password (min 6 chars).', 'error');
              return;
            }
            setUpdatingOwnPass(true);
            try {
              await changeOwnPassword(adminPassForm.currentPassword, adminPassForm.newPassword);
              setAdminPassForm({ currentPassword: '', newPassword: '' });
            } catch (err) {
              showToast(err.message || 'Failed to update password.', 'error');
            } finally {
              setUpdatingOwnPass(false);
            }
          }}
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', alignItems: 'end' }}
        >
          <div>
            <label htmlFor="own-curr-pass" className="form-label">Current Admin Password</label>
            <input
              id="own-curr-pass"
              type="password"
              className="input-field"
              value={adminPassForm.currentPassword}
              onChange={(e) => setAdminPassForm((p) => ({ ...p, currentPassword: e.target.value }))}
            />
          </div>
          <div>
            <label htmlFor="own-new-pass" className="form-label">New Admin Password (min 6 chars)</label>
            <input
              id="own-new-pass"
              type="password"
              className="input-field"
              value={adminPassForm.newPassword}
              onChange={(e) => setAdminPassForm((p) => ({ ...p, newPassword: e.target.value }))}
            />
          </div>
          <button type="submit" className="btn btn-outline" disabled={updatingOwnPass}>
            <KeyRound size={15} /> {updatingOwnPass ? 'Updating...' : 'Update Admin Password'}
          </button>
        </form>
      </section>
    </div>
  );
}
