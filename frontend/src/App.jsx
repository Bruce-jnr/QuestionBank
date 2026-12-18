import { useEffect } from 'react';
import AboutPage from './pages/AboutPage';
import AdminPage from './pages/AdminPage';
import ArticlePage from './pages/ArticlePage';
import BlogPage from './pages/BlogPage';
import ContactPage from './pages/ContactPage';
import DashboardPage from './pages/DashboardPage';
import HomePage from './pages/HomePage';
import QuestionBankPage from './pages/QuestionBankPage';
import StudentAreaPage from './pages/StudentAreaPage';
import StudentSignInPage from './pages/StudentSignInPage';
import StudySessionPage from './pages/StudySessionPage';
import StudyGuidePage from './pages/StudyGuidePage';
import FaqPage from './pages/FaqPage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import PricingPage from './pages/PricingPage';
import NotFoundPage from './pages/NotFoundPage';
import ConfirmationProvider from './components/ConfirmationProvider';
import { portal } from './utils/portals';
import './App.css';

function FreePracticeRedirect() {
  useEffect(() => {
    window.location.replace('/question-bank#guest-practice');
  }, []);

  return null;
}

const publicRoutes = {
  '/': HomePage,
  '/index': HomePage,
  '/study-guide': StudyGuidePage,
  '/studyguide': StudyGuidePage,
  '/question-bank': QuestionBankPage,
  '/blog': BlogPage,
  '/bloglisting': BlogPage,
  '/post': ArticlePage,
  '/about': AboutPage,
  '/contact': ContactPage,
  '/diagnostic': FreePracticeRedirect,
  '/faq': FaqPage,
  '/privacy': PrivacyPolicyPage,
  '/privacy-policy': PrivacyPolicyPage,
  '/pricing': PricingPage,
};

const adminRoutes = { '/': AdminPage, '/dashboard': DashboardPage };
const studentRoutes = { '/': StudentSignInPage, '/student-area': StudentAreaPage, '/study-session': StudySessionPage };
const localRoutes = { ...publicRoutes, '/admin': AdminPage, '/dashboard': DashboardPage, '/student-sign-in': StudentSignInPage, '/student-area': StudentAreaPage, '/study-session': StudySessionPage };

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '').replace(/\.html$/, '') || '/';
  const routes = { public: publicRoutes, admin: adminRoutes, student: studentRoutes }[portal] || localRoutes;
  const Page = Object.hasOwn(routes, path) ? routes[path] : NotFoundPage;
  return <ConfirmationProvider><Page /></ConfirmationProvider>;
}
