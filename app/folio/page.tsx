import dynamic from "next/dynamic";

const BillingFolioClient = dynamic(() => import("../../components/BillingFolioClient"), { ssr: false });

export default function Page() {
  return (
    <div>
      <BillingFolioClient />
    </div>
  );
}
