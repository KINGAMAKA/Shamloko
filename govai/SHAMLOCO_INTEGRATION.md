# Add GOVAI to SHAMLOCO Service Providers

GOVAI should be deployed as its own app and opened from SHAMLOCO using a normal external link. This keeps the two projects independent: separate repositories, Supabase projects and release cycles.

## Link to add in the SHAMLOCO Service Providers area

Replace `https://YOUR-GOVAI-DOMAIN/` with the final deployed GOVAI URL.

```html
<a class="service-provider-card govai-provider" href="https://YOUR-GOVAI-DOMAIN/" target="_blank" rel="noopener noreferrer">
  <span class="provider-icon">🤖</span>
  <span class="provider-name">GOVAI</span>
  <span class="provider-description">Zambia's Government AI</span>
  <span class="provider-action">Open GOVAI →</span>
</a>
```

The exact insertion point and styling should be matched to SHAMLOCO's current Service Providers screen. The SHAMLOCO source files were not included with this GOVAI project, so this ZIP does not modify SHAMLOCO itself. Supply the current SHAMLOCO project ZIP (or relevant service-provider page files) and the final GOVAI URL to complete that integration.
