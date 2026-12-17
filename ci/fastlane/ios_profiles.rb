# Select App Store profiles using the distribution identity in the job's match keychain.
module LynxusIosProfiles
  def self.with_profiles(ids, team, group)
    identities, status = Open3.capture2("security", "find-identity", "-v", "-p", "codesigning", ENV.fetch("CSC_KEYCHAIN"))
    raise "Could not inspect distribution keychain" unless status.success?
    hashes = identities.scan(/\b[0-9A-Fa-f]{40}\b/).map(&:upcase)
    cert = Spaceship::ConnectAPI::Certificate.all.find do |c|
      next unless %w[DISTRIBUTION IOS_DISTRIBUTION].include?(c.certificate_type)
      c.valid? && hashes.include?(Digest::SHA1.hexdigest(Base64.decode64(c.certificate_content)).upcase)
    end
    raise "No active App Store distribution certificate matches the job keychain" unless cert

    type = "IOS_APP_STORE"
    profiles = Spaceship::ConnectAPI::Profile.all(filter: { profileType: type }, includes: "bundleId,certificates")
    installed = []
    selected = {}
    ids.each do |id|
      bundle = Spaceship::ConnectAPI::BundleId.find(id)
      raise "Apple Developer bundle ID missing: #{id}" unless bundle
      candidates = profiles.select do |p|
        p.valid? && p.bundle_id&.id == bundle.id && p.certificates.any? { |c| c.id == cert.id }
      end
      path = File.join(ENV.fetch("TMPDIR"), "#{id}.mobileprovision")
      profile = candidates.find { |p| permits_group?(p, path, team, group, id) }
      unless profile
        profile = Spaceship::ConnectAPI::Profile.create(name: "Lynxus Pro #{id} #{ENV.fetch('CI_JOB_ID')}",
          profile_type: type, bundle_id_id: bundle.id, certificate_ids: [cert.id])
        unless permits_group?(profile, path, team, group, id)
          profile.delete!
          raise "The distribution profile for #{id} does not authorize #{group}. Link the App Group in Apple Developer Identifiers."
        end
      end
      destination = File.join(FastlaneCore::ProvisioningProfile.profiles_path, "#{profile.uuid}.mobileprovision")
      begin
        File.link(path, destination)
        installed << [path, destination]
      rescue Errno::EEXIST
        raise "Conflicting installed provisioning profile for #{id}" unless FileUtils.compare_file(path, destination)
      end
      selected[id] = profile.name
    end
    yield selected
  ensure
    Array(installed).reverse_each { |path, dest| File.unlink(dest) if File.identical?(path, dest) }
  end

  def self.permits_group?(profile, path, team, group, id)
    File.binwrite(path, Base64.decode64(profile.profile_content))
    data = FastlaneCore::ProvisioningProfile.parse(path)
    ent = data.fetch("Entitlements")
    data.fetch("TeamIdentifier").include?(team) && data.fetch("ApplicationIdentifierPrefix").any? { |prefix|
      ent["application-identifier"] == "#{prefix}.#{id}"
    } && !ent["get-task-allow"] && Array(ent["com.apple.security.application-groups"]).include?(group)
  end
end
