export function renderPrivacyPolicyPage({ data, basePath, route, layout, schema }) {
  const { business, cities } = data;
  const esc = layout.escapeHtml;

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: "Privacy Policy", path: "/privacy-policy/" },
  ];

  const jsonLd = schema.wrapSchemaGraph([
    schema.buildLocalBusinessSchema(business, cities),
    schema.buildBreadcrumbSchema(breadcrumbs, business.siteUrl),
  ]);

  const mainHtml = `
    <section class="subpage-hero">
      <div class="container">
        <span class="eyebrow">Legal &amp; Customer Privacy</span>
        <h1>Privacy Policy</h1>
        <p class="hero-lead">
          How ${esc(business.legalName)} (${esc(business.address.city)}, ${esc(business.address.state)}) collects, uses, and protects information you submit when requesting a fence estimate or commercial bid.
        </p>
        <div class="subpage-badges">
          <span class="subpage-badge">Effective Date: January 1, ${esc(business.copyrightYear)}</span>
          <span class="subpage-badge">No Third-Party Data Brokering</span>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <article class="prose-card">
          <h2>1. Information We Collect</h2>
          <p>
            When you request a residential fence estimate, schedule an on-site walkthrough, or request a commercial security/automatic gate bid through uprightfence.com, we collect only the information you voluntarily provide:
          </p>
          <ul>
            <li>Contact details: full name, phone number, email address, and (for commercial inquiries) company or general contractor name.</li>
            <li>Project details: city or neighborhood, preferred fence material, target timeline, optional ballpark estimator specifications (linear footage, height, gates, tear-out preference), and project notes.</li>
            <li>Basic technical referral context: the page URL you submitted from and any campaign UTM parameters so we understand how Dayton-area customers find us.</li>
          </ul>

          <h2>2. How We Use Your Estimate Information</h2>
          <p>We use the information you submit solely to deliver local fencing services in the Miami Valley:</p>
          <ul>
            <li>Respond to your estimate or commercial bid request and schedule an on-site property-line and slope walkthrough.</li>
            <li>Prepare itemized written proposals, material specifications, and municipal permit or HOA submission checklists.</li>
            <li>Coordinate OHIO811 utility locates, installation scheduling, workmanship warranty support, and project follow-up.</li>
          </ul>
          <p><strong>We never sell, rent, or trade your personal contact information to lead-generation networks or third-party data brokers.</strong></p>

          <h2>3. Phone, SMS &amp; Email Communication Consent</h2>
          <p>
            By providing your phone number or email address on our quote form, you authorize ${esc(business.legalName)} to contact you by phone call, SMS text message, or email strictly regarding your fence estimate, scheduling, installation, or warranty service. Message and data rates may apply for text communications. You may opt out of SMS or email follow-ups at any time by replying STOP or emailing <a href="mailto:${esc(business.email)}">${esc(business.email)}</a>.
          </p>

          <h2>4. CRM &amp; Service Providers</h2>
          <p>
            To manage estimate scheduling and customer records reliably, your submitted form data may be transmitted securely over HTTPS to our designated email or field-service CRM provider (such as Formspree, Resend, Jobber, or Housecall Pro) solely on behalf of ${esc(business.legalName)}. These providers are authorized to process your inquiry only to deliver our communications and job management workflows.
          </p>

          <h2>5. Cookies, Local Tools &amp; Analytics</h2>
          <p>
            Our interactive Instant Ballpark Fence Estimator and 11-City Permit Quick-Checker run directly in your browser without requiring you to enter a phone number or email address. This website does not use invasive cross-site behavioral advertising trackers. Standard web server logs (such as anonymized request timestamps and browser error diagnostics) may be recorded by our hosting infrastructure to keep the site fast and reliable.
          </p>

          <h2>6. Data Security &amp; Retention</h2>
          <p>
            All quote submissions are transmitted over encrypted HTTPS connections, protected by input validation and automated spam filtering. We retain customer project proposals, permit documentation, and warranty records only as long as necessary to fulfill your fence installation, honor workmanship warranty commitments, and satisfy Ohio business recordkeeping obligations.
          </p>

          <h2>7. Your Privacy Choices &amp; Contact Rights</h2>
          <p>
            You may request access to, correction of, or deletion of the personal contact information you have submitted to ${esc(business.legalName)} at any time by contacting our Dayton office directly:
          </p>
          <ul>
            <li><strong>Business Name:</strong> ${esc(business.legalName)}</li>
            <li><strong>Office Address:</strong> ${esc(business.address.full)}</li>
            <li><strong>Phone:</strong> <a href="${esc(business.phoneHref)}">${esc(business.phoneDisplay)}</a></li>
            <li><strong>Email:</strong> <a href="mailto:${esc(business.email)}">${esc(business.email)}</a></li>
          </ul>
          <p style="font-size:0.86rem; color:var(--slate-500);">
            ${esc(business.disambiguationNote)}
          </p>

          <h2>8. Policy Updates</h2>
          <p>
            We may update this Privacy Policy periodically as our digital tools or Ohio regulatory requirements evolve. Any updates will be posted on this page with an updated effective date.
          </p>

          <div style="margin-top:28px; display:flex; flex-wrap:wrap; gap:12px;">
            <a href="${esc(basePath)}contact/" class="btn btn-primary btn-sm">Request Free Estimate</a>
            <a href="${esc(basePath)}" class="btn btn-secondary btn-sm">Return to Homepage</a>
          </div>
        </article>
      </div>
    </section>
  `;

  return layout.renderPage({
    route,
    title: "Privacy Policy | Upright Fence LLC — Dayton, OH",
    description:
      "Privacy Policy for Upright Fence LLC in Dayton, Ohio. Learn how we handle residential and commercial fence estimate requests, SMS/email consent, and customer data security.",
    canonicalPath: route,
    mainHtml,
    breadcrumbs,
    jsonLd,
    hasInlineEstimate: false,
    data,
  });
}
