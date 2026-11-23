import { redirect } from "next/navigation";

/**
 * Public Investor Relations section is withdrawn.
 * All traffic is directed to the authenticated Investor Login.
 */
export default function InvestorsPage() {
  redirect("/investors/login");
}
