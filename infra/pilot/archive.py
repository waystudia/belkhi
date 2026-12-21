"""Encrypted daily database backups, independently readable outside the VPS."""
import boto3, datetime, hashlib, os, sys
from botocore.config import Config
e = dict(line.rstrip().split('=',1) for line in open('/etc/belkhi/s3.env'))
c = boto3.client('s3', endpoint_url=e['S3_ENDPOINT'], region_name=e['S3_REGION'],
    aws_access_key_id=e['S3_ACCESS_KEY_ID'], aws_secret_access_key=e['S3_SECRET_ACCESS_KEY'],
    config=Config(signature_version='s3v4',s3={'addressing_style':'path'}))
bucket=e['S3_BUCKET']
key='private-backup/'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d-%H%M%S.tar.age')
with open(sys.argv[1],'rb') as f:
    digest=hashlib.file_digest(f,'sha256').digest()
    f.seek(0)
    c.upload_fileobj(f,bucket,key)
body=c.get_object(Bucket=bucket, Key=key)['Body']
check=hashlib.sha256()
for block in body.iter_chunks(chunk_size=1024*1024):check.update(block)
if check.digest()!=digest:raise ValueError('Backup readback failed')
print(key,check.hexdigest())
