# Re-runnable: sets the INR base prices (499 / 5,499 / 999 / 10,999) on the
# four Lokips subscription products, plus localizations + availability (both
# already succeeded and are idempotent-ish; re-posting them may 409 harmlessly).
#
# The price step fails with Apple's opaque "error occurred while processing
# the pricing information" 409 until the PAID APPLICATIONS AGREEMENT has been
# accepted in App Store Connect (Business → Agreements). Accept it, then:
#   cd ios && set -a && source .env.testflight && set +a
#   bundle exec ruby tools/asc_set_subscription_prices.rb
#
# Product ids were created 2026-08-21 via the API (group 'Lokips Premium
# Plans' = 22313576); their ASC ids are inlined below.
require 'spaceship'
require 'net/http'
require 'json'

token = Spaceship::ConnectAPI::Token.create(
  key_id: ENV.fetch('APP_STORE_CONNECT_API_KEY_ID'),
  issuer_id: ENV.fetch('APP_STORE_CONNECT_API_ISSUER_ID'),
  filepath: File.absolute_path(ENV.fetch('APP_STORE_CONNECT_API_KEY_PATH')),
)

def asc(method, path, token, body = nil)
  base = path.start_with?('http') ? path : "https://api.appstoreconnect.apple.com/v1/#{path}"
  uri = URI(base)
  klass = { 'get' => Net::HTTP::Get, 'post' => Net::HTTP::Post, 'patch' => Net::HTTP::Patch }[method]
  req = klass.new(uri)
  req['Authorization'] = "Bearer #{token.text}"
  req['Content-Type'] = 'application/json'
  req.body = JSON.dump(body) if body
  res = Net::HTTP.start(uri.hostname, uri.port, use_ssl: true) { |h| h.request(req) }
  parsed = begin
    JSON.parse(res.body)
  rescue StandardError
    res.body
  end
  [res.code.to_i, parsed]
end

created = {
  'com.lokips.portfolio.monthly'  => '6802085414',
  'com.lokips.portfolio.yearly'   => '6802085473',
  'com.lokips.bureaucrat.monthly' => '6802085476',
  'com.lokips.bureaucrat.yearly'  => '6802085549',
}

# ≤55 chars, checked below.
SHORT = {
  'com.lokips.portfolio.monthly'  => 'Gold crown, advanced analytics. Renews monthly.',
  'com.lokips.portfolio.yearly'   => 'Gold crown, advanced analytics. Renews yearly.',
  'com.lokips.bureaucrat.monthly' => 'Red crown, top-tier analytics. Renews monthly.',
  'com.lokips.bureaucrat.yearly'  => 'Red crown, top-tier analytics. Renews yearly.',
}
NAMES = {
  'com.lokips.portfolio.monthly'  => 'Portfolio Monthly',
  'com.lokips.portfolio.yearly'   => 'Portfolio Yearly',
  'com.lokips.bureaucrat.monthly' => 'Bureaucrat Monthly',
  'com.lokips.bureaucrat.yearly'  => 'Bureaucrat Yearly',
}
SHORT.each { |k, v| raise "#{k} desc #{v.length}" if v.length > 55 }

# All territory ids once.
territories = []
url = 'territories?limit=200'
loop do
  code, out = asc('get', url, token)
  break unless code == 200
  territories += out['data'].map { |t| t['id'] }
  nxt = out.dig('links', 'next')
  break unless nxt
  url = nxt
end
puts "territories: #{territories.length}"

TARGET_INR = {
  'com.lokips.portfolio.monthly'  => 499.0,
  'com.lokips.portfolio.yearly'   => 5499.0,
  'com.lokips.bureaucrat.monthly' => 999.0,
  'com.lokips.bureaucrat.yearly'  => 10999.0,
}

created.each do |pid, sid|
  code, out = asc('post', 'subscriptionLocalizations', token, {
    data: { type: 'subscriptionLocalizations',
            attributes: { locale: 'en-US', name: NAMES[pid], description: SHORT[pid] },
            relationships: { subscription: { data: { type: 'subscriptions', id: sid } } } }
  })
  err = out.is_a?(Hash) ? out['errors']&.first&.dig('detail') : nil
  puts "#{pid} loc: #{code} #{err}"

  # price: retry with exact IND point
  target = TARGET_INR[pid]
  best = nil
  url = "subscriptions/#{sid}/pricePoints?filter[territory]=IND&limit=200"
  loop do
    code, out = asc('get', url, token)
    break unless code == 200
    out['data'].each do |pp|
      price = pp.dig('attributes', 'customerPrice').to_f
      best = [pp['id'], price] if best.nil? || (price - target).abs < (best[1] - target).abs
    end
    nxt = out.dig('links', 'next')
    break unless nxt
    url = nxt
  end
  code, out = asc('post', 'subscriptionPrices', token, {
    data: { type: 'subscriptionPrices',
            attributes: {},
            relationships: {
              subscription: { data: { type: 'subscriptions', id: sid } },
              subscriptionPricePoint: { data: { type: 'subscriptionPricePoints', id: best[0] } },
            } }
  })
  err = out.is_a?(Hash) ? out['errors']&.first&.dig('detail') : nil
  puts "#{pid} price ₹#{best[1].to_i}: #{code} #{err}"

  code, out = asc('post', 'subscriptionAvailabilities', token, {
    data: { type: 'subscriptionAvailabilities',
            attributes: { availableInNewTerritories: true },
            relationships: {
              subscription: { data: { type: 'subscriptions', id: sid } },
              availableTerritories: { data: territories.map { |t| { type: 'territories', id: t } } },
            } }
  })
  err = out.is_a?(Hash) ? out['errors']&.first&.dig('detail') : nil
  puts "#{pid} availability: #{code} #{err}"
end
