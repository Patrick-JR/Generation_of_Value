import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard, Users, Calendar, ShoppingBag, Settings, LogOut,
  Plus, Trash2, Edit, X, Search,
  TrendingUp, DollarSign, UserPlus, Bell, Mail, Phone,
  Image, Key, ShoppingCart, Clock, Activity, MapPin, Printer
} from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from 'recharts';
import './Admin.css';

import { API_URL } from '../services/api';

async function adminFetch(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const error = new Error(body.error || 'The request failed. Please try again.');
    error.status = response.status;
    throw error;
  }
  return response;
}

function Filters({ filters, onChange, status = false }) {
  return <div className="filter-actions">
    <label>From <input type="date" value={filters.from} max={filters.to || undefined}
      onChange={event => onChange({ ...filters, from: event.target.value })} /></label>
    <label>To <input type="date" value={filters.to} min={filters.from || undefined}
      onChange={event => onChange({ ...filters, to: event.target.value })} /></label>
    {status && <label>Status <select value={filters.status} onChange={event => onChange({ ...filters, status: event.target.value })}>
      <option value="">All</option><option value="pending">Pending</option><option value="paid">Paid</option>
      <option value="refunded">Refunded</option>
    </select></label>}
  </div>;
}


const Admin = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [token] = useState(sessionStorage.getItem('gov_admin_token'));
  const [dashboardData, setDashboardData] = useState(null);
  const [filters, setFilters] = useState({ from: '', to: '', status: '' });
  const [error, setError] = useState('');
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();

  
  // Data states
  const [memberships, setMemberships] = useState([]);
  const [events, setEvents] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [settings, setSettings] = useState({});
  const [carouselSlides, setCarouselSlides] = useState([]);

  // Fetch data based on active tab
  const fetchData = useCallback(async () => {
    if (!token) return;
    setError('');
    
    try {
      const headers = { 'Authorization': `Bearer ${token}` };
      
      switch (activeTab) {
        case 'dashboard':
          const statsRes = await adminFetch(`${API_URL}/dashboard/stats?${query}`, { headers });
          const statsData = await statsRes.json();
          setDashboardData(statsData);
          break;
        case 'memberships':
          const memRes = await adminFetch(`${API_URL}/memberships`, { headers });
          const memData = await memRes.json();
          setMemberships(Array.isArray(memData) ? memData : (memData.memberships || []));
          break;
        case 'events':
          const evRes = await adminFetch(`${API_URL}/events`, { headers });
          const evData = await evRes.json();
          setEvents(Array.isArray(evData) ? evData : (evData.events || []));
          break;
        case 'shop':
          const prodRes = await adminFetch(`${API_URL}/products`, { headers });
          const prodData = await prodRes.json();
          setProducts(Array.isArray(prodData) ? prodData : (prodData.products || []));
          const ordRes = await adminFetch(`${API_URL}/orders?${query}`, { headers });
          const ordData = await ordRes.json();
          setOrders(Array.isArray(ordData) ? ordData : (ordData.orders || []));
          break;
        case 'settings':
          const setRes = await adminFetch(`${API_URL}/settings`, { headers });
          const setData = await setRes.json();
          setSettings(setData.settings || setData || {});
          const carRes = await adminFetch(`${API_URL}/carousel?all=1`, { headers });
          const carData = await carRes.json();
          setCarouselSlides(Array.isArray(carData) ? carData : (carData.slides || []));
          break;
      }
    } catch (error) {
      if (error.status === 401) {
        sessionStorage.removeItem('gov_admin_token');
        window.location.reload();
      } else setError(error.message);
    } finally {
      setLoading(false);
    }
  }, [activeTab, token, query]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleLogout = () => {
    sessionStorage.removeItem('gov_admin_token');
    navigate('/');
  };

  const tabs = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'memberships', label: 'Memberships', icon: Users },
    { id: 'events', label: 'Events', icon: Calendar },
    { id: 'shop', label: 'Shop', icon: ShoppingBag },
    { id: 'settings', label: 'Settings', icon: Settings }
  ];

  if (loading) {
    return (
      <div className="admin-loading">
        <div className="loading-spinner"></div>
        <p>Loading dashboard...</p>
      </div>
    );
  }

  return (
    <div className="admin-page">
      {/* Sidebar */}
      <aside className="admin-sidebar">
        <div className="sidebar-header">
          <div className="admin-logo">
            <span className="logo-icon">G</span>
            <div className="logo-text">
              <span className="logo-main">GOV</span>
              <span className="logo-sub">Admin Panel</span>
            </div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={`nav-item ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <tab.icon size={20} />
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button className="logout-btn" onClick={handleLogout}>
            <LogOut size={20} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="admin-main">
        {error && <p role="alert">{error}</p>}
        {activeTab === 'dashboard' && <DashboardTab data={dashboardData} filters={filters} onFilters={setFilters} />}
        {activeTab === 'memberships' && <MembershipsTab memberships={memberships} token={token} refresh={fetchData} />}
        {activeTab === 'events' && <EventsTab events={events} token={token} refresh={fetchData} />}
        {activeTab === 'shop' && <ShopTab products={products} orders={orders} token={token} refresh={fetchData} filters={filters} onFilters={setFilters} query={query} />}
        {activeTab === 'settings' && <SettingsTab settings={settings} slides={carouselSlides} token={token} refresh={fetchData} />}
      </main>
    </div>
  );
};

// Dashboard Tab Component
const DashboardTab = ({ data, filters, onFilters }) => {
  if (!data) return <div>Loading...</div>;

  const membershipChartData = data.membershipByMonth.map(m => ({
    month: m.month.split('-')[1],
    count: m.count
  }));

  const revenueChartData = data.ordersByMonth.map(m => ({
    month: m.month.split('-')[1],
    revenue: m.revenue || 0
  }));

  return (
    <motion.div
      className="dashboard-content"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="dashboard-header">
        <div>
          <h1>Dashboard Overview</h1>
          <Filters filters={filters} onChange={onFilters} />
          <p>Welcome back! Here's what's happening with GOV.</p>
        </div>
        <div className="header-date">
          <Clock size={16} />
          {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="stats-grid">
        <motion.div
          className="stat-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <div className="stat-icon" style={{ background: 'linear-gradient(135deg, #D4AF37, #B8860B)' }}>
            <Users size={24} />
          </div>
          <div className="stat-info">
            <span className="stat-value">{data.stats?.memberships || 0}</span>
            <span className="stat-label">Total Members</span>
            
          </div>
        </motion.div>

        <motion.div
          className="stat-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
        >
          <div className="stat-icon" style={{ background: 'linear-gradient(135deg, #10b981, #059669)' }}>
            <DollarSign size={24} />
          </div>
          <div className="stat-info">
            <span className="stat-value">K{data.stats?.totalRevenue?.toLocaleString() || 0}</span>
            <span className="stat-label">Sales Collected</span>
            <span>K{data.stats?.refunded?.toLocaleString() || 0} refunded</span>
            <span className="stat-change positive">{data.stats?.paidOrders || 0} paid · {data.stats?.pendingOrders || 0} pending</span>
          </div>
        </motion.div>

        <motion.div
          className="stat-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <div className="stat-icon" style={{ background: 'linear-gradient(135deg, #3b82f6, #1d4ed8)' }}>
            <ShoppingBag size={24} />
          </div>
          <div className="stat-info">
            <span className="stat-value">{data.stats?.products || 0}</span>
            <span className="stat-label">Products</span>
            <span className="stat-change">In shop</span>
          </div>
        </motion.div>

        <motion.div
          className="stat-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
        >
          <div className="stat-icon" style={{ background: 'linear-gradient(135deg, #8b5cf6, #6d28d9)' }}>
            <Calendar size={24} />
          </div>
          <div className="stat-info">
            <span className="stat-value">{data.stats?.events || 0}</span>
            <span className="stat-label">Active Events</span>
            
          </div>
        </motion.div>
      </div>

      {/* Charts Row */}
      <div className="charts-row">
        <motion.div
          className="chart-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
        >
          <div className="chart-header">
            <h3><TrendingUp size={20} /> Membership Growth</h3>
          </div>
          <div className="chart-container">
            <ResponsiveContainer width="100%" height={250}>
              <LineChart data={membershipChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="month" stroke="#6b7280" />
                <YAxis stroke="#6b7280" />
                <Tooltip />
                <Line type="monotone" dataKey="count" stroke="#D4AF37" strokeWidth={3} dot={{ fill: '#D4AF37' }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </motion.div>

        <motion.div
          className="chart-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
        >
          <div className="chart-header">
            <h3><DollarSign size={20} /> Paid Sales by Month</h3>
          </div>
          <div className="chart-container">
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={revenueChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="month" stroke="#6b7280" />
                <YAxis stroke="#6b7280" />
                <Tooltip />
                <Bar dataKey="revenue" fill="#D4AF37" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.div>
      </div>

      {/* Bottom Row */}
      <div className="bottom-row">
        <motion.div
          className="recent-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
        >
          <div className="card-header">
            <h3><UserPlus size={20} /> Recent Memberships</h3>
            <span className="badge">{data.recentMemberships?.length || 0} new</span>
          </div>
          <div className="recent-list">
            {data.recentMemberships?.slice(0, 5).map((m, i) => (
              <div key={i} className="recent-item">
                <div className="recent-avatar">
                  {(m.full_name || m.name || 'M').charAt(0)}
                </div>
                <div className="recent-info">
                  <span className="recent-name">{m.full_name || m.name}</span>
                  <span className="recent-meta">{m.email} • {m.location || 'Lusaka'}</span>
                </div>
                <span className={`status-badge ${m.status}`}>{m.status}</span>
              </div>
            ))}
            {(!data.recentMemberships || data.recentMemberships.length === 0) && (
              <p className="no-data">No recent memberships</p>
            )}
          </div>
        </motion.div>

        <motion.div
          className="popular-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.45 }}
        >
          <div className="card-header">
            <h3><TrendingUp size={20} /> Popular Products</h3>
          </div>
          <div className="popular-list">
            {data.popularProducts?.map((p, i) => (
              <div key={i} className="popular-item">
                <span className="rank">#{i + 1}</span>
                <span className="popular-name">{p.name}</span>
                <span className="popular-sales">{p.sold || 0} sold</span>
              </div>
            ))}
            {(!data.popularProducts || data.popularProducts.length === 0) && (
              <p className="no-data">No order data yet</p>
            )}
          </div>
        </motion.div>

        <motion.div
          className="quick-actions-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
        >
          <div className="card-header">
            <h3><Activity size={20} /> Quick Actions</h3>
          </div>
          <div className="quick-actions">
            <button className="quick-action"><Plus size={18} /> Add Event</button>
            <button className="quick-action"><Plus size={18} /> Add Product</button>
            <button className="quick-action"><Mail size={18} /> Send Newsletter</button>
            <button className="quick-action"><Bell size={18} /> Push Notification</button>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
};

// Memberships Tab Component
const MembershipsTab = ({ memberships, token, refresh }) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [reviewId, setReviewId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const printRef = useRef(null);

  const reviewed = memberships.find(member => member.id === reviewId);
  const query = search.trim().toLowerCase();
  const filteredMemberships = memberships.filter(member =>
    (filter === 'all' || member.status === filter) &&
    [member.full_name, member.email, member.phone, member.membershipNumber].some(value =>
      (value || '').toLowerCase().includes(query))
  );
  function selectMember(id) {
    setFeedback('');
    setReviewId(id);
  }

  async function updateStatus(member, status) {
    setSaving(true);
    setFeedback('');
    try {
      const response = await adminFetch(`${API_URL}/memberships/${member.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await response.json();
      await refresh();
      setFeedback(status === 'approved'
        ? `Approved as ${data.member.membershipNumber}. ${data.member.approvalEmailSentAt ? 'Approval email accepted by Resend.' : 'Approval email is pending.'}`
        : 'Application marked contacted.');
    } catch (error) {
      setFeedback(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteMembership(member) {
    if (!window.confirm(`Delete the application for ${member.full_name}?`)) return;
    try {
      await adminFetch(`${API_URL}/memberships/${member.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      setReviewId(null);
      await refresh();
    } catch (error) {
      setFeedback(error.message);
    }
  }

  function printMembership(type) {
    const body = document.body;
    const cleanup = () => {
      delete body.dataset.govMembershipPrint;
      document.title = printRef.current || document.title;
    };
    printRef.current = document.title;
    body.dataset.govMembershipPrint = type;
    document.title = type === 'member' ? 'GOV Membership Record' : 'GOV Membership Register';
    window.addEventListener('afterprint', cleanup, { once: true });
    window.print();
  }

  const formatDate = date => date
    ? new Date(date).toLocaleDateString('en-ZM', { timeZone: 'Africa/Lusaka', dateStyle: 'medium' })
    : '—';

  const reviewFields = reviewed ? [
    ['Full name', reviewed.full_name], ['Youth membership ID', reviewed.membershipNumber],
    ['Status', reviewed.status], ['Applied', formatDate(reviewed.created_at)], ['Approved', formatDate(reviewed.approvedAt)],
    ['Phone', reviewed.phone], ['Email', reviewed.email], ['Age range', reviewed.age_range],
    ['Area', reviewed.location], ['Department interest', reviewed.department],
    ['Parent or guardian', reviewed.guardianName], ['Parent or guardian phone', reviewed.guardianPhone],
    ['How they heard about GOV', reviewed.referral], ['Applicant’s note', reviewed.message],
  ] : [];

  return (
    <motion.div className="tab-content" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
      <div className="tab-header">
        <div><h1>Membership Management</h1><p>Review and print youth membership applications</p></div>
      </div>

      {reviewed ? (
        <section className="membership-review">
          <div className="toolbar">
            <button type="button" className="btn btn-secondary" onClick={() => selectMember(null)}>Back to members</button>
            <button type="button" className="btn btn-secondary" onClick={() => printMembership('member')}><Printer size={16} /> Print record</button>
          </div>
          {feedback && <p role="status">{feedback}</p>}
          <article className="membership-print-record" aria-label="Membership review">
            <h2>GOV Youth Membership Record</h2>
            <p>Generation of Value · Praise Christian Centre Matero</p>
            <dl className="membership-review-fields">
              {reviewFields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}
            </dl>
          </article>
          <p className="membership-email-status">
            Registration email: {reviewed.registrationEmailSentAt ? 'Accepted by Resend' : reviewed.applicationKey ? 'Pending' : 'Unavailable for this application'}.
            {' '}Approval email: {reviewed.approvalEmailSentAt ? 'Accepted by Resend' : reviewed.membershipNumber ? 'Pending' : 'Awaiting approval'}.
          </p>
          <div className="toolbar">
            {!reviewed.membershipNumber && <button type="button" className="btn btn-primary" disabled={saving || !reviewed.email}
              onClick={() => updateStatus(reviewed, 'approved')}>Approve application</button>}
            {reviewed.status === 'pending' && <button type="button" className="btn btn-secondary" disabled={saving}
              onClick={() => updateStatus(reviewed, 'contacted')}>Mark contacted</button>}
            <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => deleteMembership(reviewed)}>Delete record</button>
          </div>
        </section>
      ) : (
        <>
          <div className="toolbar">
            <div className="search-box">
              <Search size={18} />
              <input type="search" aria-label="Search members" placeholder="Search by name, phone, email, or ID"
                value={search} onChange={event => setSearch(event.target.value)} />
            </div>
            <select aria-label="Filter by membership status" value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="contacted">Contacted</option>
            </select>
            <button type="button" className="btn btn-secondary" disabled={!filteredMemberships.length}
              onClick={() => printMembership('list')}><Printer size={16} /> Print list</button>
          </div>
          <div className="data-table">
            <table>
              <thead><tr><th>Name</th><th>Membership ID</th><th>Email</th><th>Phone</th><th>Age</th><th>Status</th><th>Applied</th><th>Actions</th></tr></thead>
              <tbody>{filteredMemberships.map(member => (
                <tr key={member.id}>
                  <td className="name-cell">{member.full_name}</td><td>{member.membershipNumber || '—'}</td>
                  <td>{member.email}</td><td>{member.phone}</td><td>{member.age_range}</td>
                  <td><span className={`status-badge ${member.status}`}>{member.status}</span></td>
                  <td>{formatDate(member.created_at)}</td>
                  <td><button type="button" className="btn btn-secondary" onClick={() => selectMember(member.id)}>Review</button></td>
                </tr>
              ))}</tbody>
            </table>
            {!filteredMemberships.length && <div className="empty-state"><Users size={48} /><h3>No memberships found</h3></div>}
          </div>
          <article className="membership-print-list" aria-hidden="true">
            <h2>GOV Youth Membership Register</h2>
            <p>Generation of Value · Praise Christian Centre Matero · {filteredMemberships.length} records</p>
            <table>
              <thead><tr><th>Name</th><th>Membership ID</th><th>Status</th><th>Applied</th><th>Approved</th></tr></thead>
              <tbody>{filteredMemberships.map(member => (
                <tr key={member.id}><td>{member.full_name}</td><td>{member.membershipNumber || '—'}</td><td>{member.status}</td>
                  <td>{formatDate(member.created_at)}</td><td>{formatDate(member.approvedAt)}</td></tr>
              ))}</tbody>
            </table>
          </article>
        </>
      )}
    </motion.div>
  );
};

// Events Tab Component
const EventsTab = ({ events, token, refresh }) => {
  const [showModal, setShowModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [formData, setFormData] = useState({
    title: '', date: '', time: '', location: '', description: '', category: 'Special', highlight: false
  });

  const openModal = (event = null) => {
    if (event) {
      setEditingEvent(event);
      setFormData({
        title: event.title,
        date: event.date,
        time: event.time,
        location: event.location,
        description: event.description,
        category: event.category,
        highlight: !!event.highlight
      });
    } else {
      setEditingEvent(null);
      setFormData({ title: '', date: '', time: '', location: '', description: '', category: 'Special', highlight: false });
    }
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const url = editingEvent
        ? `${API_URL}/events/${editingEvent.id}`
        : `${API_URL}/events`;
      const method = editingEvent ? 'PUT' : 'POST';
      
      await adminFetch(url, {
        method,
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });
      setShowModal(false);
      refresh();
    } catch (error) {
      window.alert(error.message);
    }
  };

  const deleteEvent = async (id) => {
    if (window.confirm('Delete this event?')) {
      try {
        await adminFetch(`${API_URL}/events/${id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        refresh();
      } catch (error) {
        window.alert(error.message);
      }
    }
  };

  return (
    <motion.div
      className="tab-content"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="tab-header">
        <div>
          <h1>Events Management</h1>
          <p>Create and manage church events</p>
        </div>
        <button className="btn btn-primary" onClick={() => openModal()}>
          <Plus size={18} /> Add Event
        </button>
      </div>

      <div className="cards-grid">
        {events.map((event) => (
          <div key={event.id} className={`event-card ${event.highlight ? 'highlight' : ''}`}>
            {event.highlight && <div className="highlight-badge">Featured</div>}
            <div className="event-content">
              <h3>{event.title}</h3>
              <p className="event-date"><Calendar size={14} /> {event.date}</p>
              <p className="event-time"><Clock size={14} /> {event.time}</p>
              <p className="event-location"><MapPin size={14} /> {event.location}</p>
              <p className="event-desc">{event.description}</p>
              <span className="category-badge">{event.category}</span>
            </div>
            <div className="event-actions">
              <button className="icon-btn" onClick={() => openModal(event)}><Edit size={16} /></button>
              <button className="icon-btn danger" onClick={() => deleteEvent(event.id)}><Trash2 size={16} /></button>
            </div>
          </div>
        ))}
      </div>

      {/* Modal */}
      <AnimatePresence>
        {showModal && (
          <motion.div
            className="modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            onClick={() => setShowModal(false)}
          >
            <motion.div
              className="modal-content"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <h2>{editingEvent ? 'Edit Event' : 'Add New Event'}</h2>
                <button className="close-btn" onClick={() => setShowModal(false)}><X size={20} /></button>
              </div>
              <form onSubmit={handleSubmit}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Event Title *</label>
                    <input
                      type="text"
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Category</label>
                    <select
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    >
                      <option value="Special">Special</option>
                      <option value="Monthly">Monthly</option>
                      <option value="Weekly">Weekly</option>
                      <option value="Quarterly">Quarterly</option>
                      <option value="Annual">Annual</option>
                    </select>
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Date *</label>
                    <input
                      type="text"
                      value={formData.date}
                      onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                      placeholder="e.g., September 6, 2026"
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Time *</label>
                    <input
                      type="text"
                      value={formData.time}
                      onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                      placeholder="e.g., 08:00 to 13:00"
                      required
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label>Location</label>
                  <input
                    type="text"
                    value={formData.location}
                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                    placeholder="Event location"
                  />
                </div>
                <div className="form-group">
                  <label>Description</label>
                  <textarea
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    rows={3}
                  />
                </div>
                <div className="form-group checkbox">
                  <label>
                    <input
                      type="checkbox"
                      checked={formData.highlight}
                      onChange={(e) => setFormData({ ...formData, highlight: e.target.checked })}
                    />
                    Highlight as featured event
                  </label>
                </div>
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    {editingEvent ? 'Update Event' : 'Create Event'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

// Shop Tab Component
const ShopTab = ({ products, orders, token, refresh, filters, onFilters, query }) => {
  const [activeSection, setActiveSection] = useState('products');
  const [showModal, setShowModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [formData, setFormData] = useState({
    name: '', description: '', price: '', colors: '', sizes: '', image: 'golf_tshirt', in_stock: true
  });

  async function downloadReport(name) {
    try {
      const response = await adminFetch(`${API_URL}/reports/${name}.csv?${query}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `gov-${name}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      window.alert(error.message);
    }
  }

  async function recordPayment(order, refund = false) {
    let amount;
    if (refund) {
      const value = window.prompt('Enter the total amount already refunded for this order in kwacha.');
      if (!value) return;
      amount = Number(value);
    } else if (!window.confirm(`Record K${order.total_amount} received for order #${order.id}?`)) return;
    try {
      await adminFetch(`${API_URL}/orders/${order.id}/${refund ? 'refund-records' : 'paid'}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount }),
      });
      refresh();
    } catch (error) {
      window.alert(error.message);
    }
  }

  const openModal = (product = null) => {
    if (product) {
      setEditingProduct(product);
      setFormData({
        name: product.name,
        description: product.description,
        price: product.price,
        colors: product.colors,
        sizes: product.sizes,
        image: product.image || 'golf_tshirt',
        in_stock: Boolean(product.in_stock)
      });
    } else {
      setEditingProduct(null);
      setFormData({ name: '', description: '', price: '', colors: '', sizes: '', image: 'golf_tshirt', in_stock: true });
    }
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const url = editingProduct
        ? `${API_URL}/products/${editingProduct.id}`
        : `${API_URL}/products`;
      const method = editingProduct ? 'PUT' : 'POST';
      
      await adminFetch(url, {
        method,
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });
      setShowModal(false);
      refresh();
    } catch (error) {
      window.alert(error.message);
    }
  };

  const deleteProduct = async (id) => {
    if (window.confirm('Delete this product?')) {
      try {
        await adminFetch(`${API_URL}/products/${id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        refresh();
      } catch (error) {
        window.alert(error.message);
      }
    }
  };

  return (
    <motion.div
      className="tab-content"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="tab-header">
        <div>
          <h1>Shop Management</h1>
          <p>Manage products and orders</p>
        </div>
        <button className="btn btn-primary" onClick={() => openModal()}>
          <Plus size={18} /> Add Product
        </button>
      </div>

      <div className="section-tabs">
        <button
          className={`section-tab ${activeSection === 'products' ? 'active' : ''}`}
          onClick={() => setActiveSection('products')}
        >
          <ShoppingBag size={18} /> Products ({products.length})
        </button>
        <button
          className={`section-tab ${activeSection === 'orders' ? 'active' : ''}`}
          onClick={() => setActiveSection('orders')}
        >
          <ShoppingCart size={18} /> Orders ({orders.length})
        </button>
      </div>

      {activeSection === 'products' && (
        <div className="products-grid">
          {products.map((product) => (
            <div key={product.id} className="product-card">
              <div className={`product-placeholder ${product.image}`}>
                <ShoppingBag size={32} />
              </div>
              <div className="product-info">
                <h3>{product.name}</h3>
                <p className="price">K{product.price}</p>
                <p className="desc">{product.description}</p>
              </div>
              <div className="product-actions">
                <button className="icon-btn" onClick={() => openModal(product)}><Edit size={16} /></button>
                <button className="icon-btn danger" onClick={() => deleteProduct(product.id)}><Trash2 size={16} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeSection === 'orders' && (
        <div className="data-table">
          <Filters filters={filters} onChange={onFilters} status />
          <button type="button" className="btn btn-secondary" onClick={() => downloadReport('sales')}>Export sales CSV</button>
          <button type="button" className="btn btn-secondary" onClick={() => downloadReport('customers')}>Export customers CSV</button>
          <table>
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Customer</th>
                <th>Contact</th>
                <th>Items</th>
                <th>Total</th>
                <th>Status</th>
                <th>Paid</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td>#{order.id}</td>
                  <td>{order.customer_name}</td>
                  <td>{order.customer_phone}<br />{order.email}</td>
                  <td className="items-cell">
                    {order.items.map((item, i) => (
                      <span key={i} className="item-tag">{item.name} x{item.quantity}</span>
                    ))}
                  </td>
                  <td>K{order.total_amount}</td>
                  <td><span className={`status-badge ${order.status}`}>{order.status}</span></td>
                  <td>{order.paid_at ? new Date(order.paid_at).toLocaleDateString('en-ZM', { timeZone: 'Africa/Lusaka' }) : '—'}</td>
                  <td>
                    {order.provider === 'manual' && order.status === 'pending' && <button className="btn btn-secondary" type="button" onClick={() => recordPayment(order)}>Record payment</button>}
                    {order.status === 'paid' && <>
                      {order.refunded_amount > 0 && <span>K{order.refunded_amount} refunded </span>}
                      <button className="btn btn-secondary" type="button" onClick={() => recordPayment(order, true)}>Record refund</button>
                    </>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {orders.length === 0 && (
            <div className="empty-state">
              <ShoppingCart size={48} />
              <h3>No orders yet</h3>
              <p>Orders will appear here when customers make purchases</p>
            </div>
          )}
        </div>
      )}

      {/* Modal */}
      <AnimatePresence>
        {showModal && (
          <motion.div
            className="modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            onClick={() => setShowModal(false)}
          >
            <motion.div
              className="modal-content"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <h2>{editingProduct ? 'Edit Product' : 'Add New Product'}</h2>
                <button className="close-btn" onClick={() => setShowModal(false)}><X size={20} /></button>
              </div>
              <form onSubmit={handleSubmit}>
                <div className="form-group">
                  <label>Product Name *</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Description</label>
                  <textarea
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    rows={2}
                  />
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Price (K) *</label>
                    <input
                      type="number" min="0.01" step="0.01"
                      value={formData.price}
                      onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Image Type</label>
                    <select value={formData.image} onChange={(e) => setFormData({ ...formData, image: e.target.value })}>
                      {['golf_tshirt', 'serving_god_hoodie', 'hoodie_serving', 'shirt_serving', 'shirt_rooted', 'notebook_serving', 'pouch_serving', 'pouch_rooted', 'bottle_serving', 'tote_serving', 'tote_serving_black', 'tote_rooted', 'bag_serving', 'bag_rooted', 'skin', 'cap', 'wristband'].map(image => <option key={image} value={image}>{image.replaceAll('_', ' ')}</option>)}
                    </select>
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Colors (comma separated)</label>
                    <input
                      type="text"
                      value={formData.colors}
                      onChange={(e) => setFormData({ ...formData, colors: e.target.value })}
                      placeholder="Black,White,Gold"
                    />
                  </div>
                  <div className="form-group">
                    <label>Sizes (comma separated)</label>
                    <input
                      type="text"
                      value={formData.sizes}
                      onChange={(e) => setFormData({ ...formData, sizes: e.target.value })}
                      placeholder="S,M,L,XL"
                    />
                  </div>
                </div>
                <label><input type="checkbox" checked={formData.in_stock}
                  onChange={event => setFormData({ ...formData, in_stock: event.target.checked })} /> In stock</label>
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    {editingProduct ? 'Update Product' : 'Create Product'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

// Settings Tab Component
const SettingsTab = ({ settings, slides, token, refresh }) => {
  const [formData, setFormData] = useState({
    word_of_year: settings?.word_of_year || '',
    mission: settings?.mission || '',
    church_name: settings?.church_name || '',
    email: settings?.email || '',
    phone: settings?.phone || '',
    address: settings?.address || '',
    service_time: settings?.service_time || ''
  });

  async function saveSlide(event, id) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await adminFetch(`${API_URL}/carousel/${id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...Object.fromEntries(form), active: form.has('active') }),
      });
      refresh();
    } catch (error) {
      window.alert(error.message);
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await adminFetch(`${API_URL}/settings`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });
      alert('Settings saved successfully!');
    } catch (error) {
      window.alert(error.message);
    }
  };

  return (
    <motion.div
      className="tab-content"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="tab-header">
        <div>
          <h1>Settings</h1>
          <p>Manage website content and configurations</p>
        </div>
      </div>

      <div className="settings-grid">
        <div className="settings-card">
          <h3><Key size={20} /> Content Settings</h3>
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label>Word of the Year</label>
              <input
                type="text"
                value={formData.word_of_year}
                onChange={(e) => setFormData({ ...formData, word_of_year: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Mission Statement</label>
              <input
                type="text"
                value={formData.mission}
                onChange={(e) => setFormData({ ...formData, mission: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Church Name</label>
              <input
                type="text"
                value={formData.church_name}
                onChange={(e) => setFormData({ ...formData, church_name: e.target.value })}
              />
            </div>
            <button type="submit" className="btn btn-primary">
              Save Settings
            </button>
          </form>
        </div>

        <div className="settings-card">
          <h3><Phone size={20} /> Contact Information</h3>
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label>Email</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Phone</label>
              <input
                type="text"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Address</label>
              <input
                type="text"
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Service Time</label>
              <input
                type="text"
                value={formData.service_time}
                onChange={(e) => setFormData({ ...formData, service_time: e.target.value })}
              />
            </div>
            <button type="submit" className="btn btn-primary">
              Update Contact
            </button>
          </form>
        </div>

        <div className="settings-card">
          <h3><Image size={20} /> Carousel Slides</h3>
          <div className="slides-list">
            {slides.map(slide => (
              <form key={slide.id} className="form-group" onSubmit={event => saveSlide(event, slide.id)}>
                <label>Title <input name="title" defaultValue={slide.title} required /></label>
                <label>Subtitle <input name="subtitle" defaultValue={slide.subtitle} /></label>
                <label>Description <textarea name="description" defaultValue={slide.description} /></label>
                <label>Primary button <input name="cta_text" defaultValue={slide.cta_text} /></label>
                <label>Primary link <input name="cta_link" defaultValue={slide.cta_link} /></label>
                <label>Secondary button <input name="secondaryText" defaultValue={slide.secondaryText} /></label>
                <label>Secondary link <input name="secondaryLink" defaultValue={slide.secondaryLink} /></label>
                <label><input name="active" type="checkbox" defaultChecked={Boolean(slide.active)} /> Visible</label>
                <button className="btn btn-secondary" type="submit">Save slide</button>
              </form>
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default Admin;
