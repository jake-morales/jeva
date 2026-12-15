import { UpdatePasswordForm } from '@/components/update-password-form'
import { JevaMark } from '@/components/jeva-mark'

export default function UpdatePasswordPage() {
  return (
    <div className="flex min-h-svh flex-col items-center bg-background px-5 py-12 md:py-20">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 text-center">
          <JevaMark className="text-2xl" />
        </div>
        <UpdatePasswordForm />
      </div>
    </div>
  )
}
