import os
import base64
import glob

def generate_secrets(env_file, output_file):
    secrets = {}
    config_map_data = {}
    
    with open(env_file, 'r') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            key, value = line.split('=', 1)
            if 'SECRET' in key or 'PASSWORD' in key:
                secrets[key] = base64.b64encode(value.encode()).decode()
            else:
                config_map_data[key] = value

    with open(output_file, 'w') as f:
        f.write("apiVersion: v1\n")
        f.write("kind: Secret\n")
        f.write("metadata:\n")
        f.write("  name: sepetix-secrets\n")
        f.write("  namespace: sepetix\n")
        f.write("type: Opaque\n")
        f.write("data:\n")
        for key, value in secrets.items():
            f.write(f"  {key}: {value}\n")
            
    return config_map_data

def generate_configmaps(config_map_data, output_file):
    with open(output_file, 'w') as f:
        # Environment Variables ConfigMap
        f.write("apiVersion: v1\n")
        f.write("kind: ConfigMap\n")
        f.write("metadata:\n")
        f.write("  name: sepetix-env\n")
        f.write("  namespace: sepetix\n")
        f.write("data:\n")
        for key, value in config_map_data.items():
            f.write(f"  {key}: \"{value}\"\n")
        
        f.write("---\n")
        
        # Tyk Config ConfigMap
        f.write("apiVersion: v1\n")
        f.write("kind: ConfigMap\n")
        f.write("metadata:\n")
        f.write("  name: tyk-config\n")
        f.write("  namespace: sepetix\n")
        f.write("data:\n")
        with open('api-gateway/tyk.standalone.conf', 'r') as tyk_conf:
            content = tyk_conf.read()
            # Indent content
            content = "\n".join(["    " + line for line in content.splitlines()])
            f.write(f"  tyk.conf: |\n{content}\n")

        f.write("---\n")

        # Tyk Apps ConfigMap
        f.write("apiVersion: v1\n")
        f.write("kind: ConfigMap\n")
        f.write("metadata:\n")
        f.write("  name: tyk-apps\n")
        f.write("  namespace: sepetix\n")
        f.write("data:\n")
        for app_file in glob.glob('api-gateway/apps/*.json'):
            filename = os.path.basename(app_file)
            with open(app_file, 'r') as af:
                content = af.read()
                content = "\n".join(["    " + line for line in content.splitlines()])
                f.write(f"  {filename}: |\n{content}\n")

        f.write("---\n")

        # Tyk Policies ConfigMap
        f.write("apiVersion: v1\n")
        f.write("kind: ConfigMap\n")
        f.write("metadata:\n")
        f.write("  name: tyk-policies\n")
        f.write("  namespace: sepetix\n")
        f.write("data:\n")
        for policy_file in glob.glob('api-gateway/policies/*.json'):
            filename = os.path.basename(policy_file)
            with open(policy_file, 'r') as pf:
                content = pf.read()
                content = "\n".join(["    " + line for line in content.splitlines()])
                f.write(f"  {filename}: |\n{content}\n")

        f.write("---\n")

        # Postgres Init Script ConfigMap
        f.write("apiVersion: v1\n")
        f.write("kind: ConfigMap\n")
        f.write("metadata:\n")
        f.write("  name: postgres-init-script\n")
        f.write("  namespace: sepetix\n")
        f.write("data:\n")
        with open('services/postgresql/setup-all.sh', 'r') as f_script:
            content = f_script.read()
            content = "\n".join(["    " + line for line in content.splitlines()])
            f.write(f"  setup-all.sh: |\n{content}\n")

        f.write("---\n")

        # Postgres SQL Files ConfigMap
        f.write("apiVersion: v1\n")
        f.write("kind: ConfigMap\n")
        f.write("metadata:\n")
        f.write("  name: postgres-sql-files\n")
        f.write("  namespace: sepetix\n")
        f.write("data:\n")
        for sql_file in glob.glob('services/postgresql/sql/*.sql'):
            filename = os.path.basename(sql_file)
            with open(sql_file, 'r') as f_sql:
                content = f_sql.read()
                content = "\n".join(["    " + line for line in content.splitlines()])
                f.write(f"  {filename}: |\n{content}\n")

if __name__ == "__main__":
    config_data = generate_secrets('.env', 'k8s/secrets.yaml')
    generate_configmaps(config_data, 'k8s/configmaps.yaml')
