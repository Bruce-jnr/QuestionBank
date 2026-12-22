import AuthLayout from '../components/AuthLayout';
import StudentSignInForm from '../components/StudentSignInForm';
import { publicUrl } from '../utils/portals';

export default function StudentSignInPage() {
  return (
    <AuthLayout
      illustration={<img alt="" src="/images/student-studying.webp" width={1000} height={1250} />}
      footer={<a href={publicUrl('/question-bank')}>Try the free Question Bank</a>}
    >
      <StudentSignInForm />
    </AuthLayout>
  );
}
