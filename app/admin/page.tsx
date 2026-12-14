import Link from "next/link";
import Header from "@/components/Header";

// The admin portal is just a set of links for now. The old weekender dashboard
// (April 2026) has been removed.
export default function AdminPage() {
  return (
    <>
      <Header />
      <main className="min-h-screen bg-cloud-dancer px-[5%] py-[60px]">
        <div className="max-w-[600px] mx-auto">
          <h1 className="font-spartan font-semibold text-[28px] md:text-[36px] mb-6">Admin</h1>
          <Link
            href="/admin/claims"
            className="block bg-white rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow"
          >
            <span className="block font-spartan font-semibold text-lg">Expense claims</span>
            <span className="block text-sm text-text-dark/60 mt-1">Approve, reject and mark claims paid</span>
          </Link>
        </div>
      </main>
    </>
  );
}
