import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { HelmetProvider, Helmet } from 'react-helmet-async';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import Home from './pages/Home';
import About from './pages/About';
import Leadership from './pages/Leadership';
import Events from './pages/Events';
import Voice from './pages/Voice';
import Contact from './pages/Contact';
import Shop from './pages/Shop';
import { lazy, Suspense } from 'react';
import { PublicContent } from './services/publicContent';
const Admin = lazy(() => import('./pages/Admin'));
const Membership = lazy(() => import('./pages/Membership'));
import AdminProtected from './components/AdminProtected';
import { useLocation } from 'react-router-dom';
import { useEffect } from 'react';

const ScrollToTop = () => {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
      return;
    }
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'instant'
    });
  }, [pathname, hash]);
  return null;
};

function App() {
  return (
    <HelmetProvider>
      <PublicContent>
      <Router>
        <ScrollToTop />
        <div className="app">
          <Helmet>
            <title>Generation of Value, GOV | Praise Christian Centre Matero</title>
            <meta name="description" content="Generation of Value is the official youth ministry of Praise Christian Centre Matero. Raising young people who understand their purpose and bring value to society through Christ." />
            <link rel="preconnect" href="https://fonts.googleapis.com" />
            <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
            <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700;800;900&family=Playfair+Display:wght@700;800;900&display=swap" rel="stylesheet" />
          </Helmet>
          <Navbar />
          <main>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/about" element={<About />} />
              <Route path="/leadership" element={<Leadership />} />
              <Route path="/events" element={<Events />} />
              <Route path="/voice" element={<Voice />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/members" element={<Suspense fallback={<p role="status">Loading membership form…</p>}><Membership /></Suspense>} />
              <Route path="/shop" element={<Shop />} />
              <Route path="*" element={<p className="container">Page not found.</p>} />
              <Route path="/admin" element={<AdminProtected><Suspense fallback={<p role="status">Loading dashboard…</p>}><Admin /></Suspense></AdminProtected>} />
            </Routes>
          </main>
          <Footer />
        </div>
      </Router>
      </PublicContent>
    </HelmetProvider>
  );
}

export default App;
